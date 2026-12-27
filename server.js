
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const rooms = new Map();
const token = () => crypto.randomBytes(24).toString('hex');

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    let j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function card() {
  let cols = Array.from({ length: 5 }, (_, c) =>
    shuffle(Array.from({ length: 15 }, (_, i) => c * 15 + i + 1)).slice(0, 5)
  );

  return Array.from({ length: 25 }, (_, i) =>
    i === 12 ? 0 : cols[i % 5][Math.floor(i / 5)]
  );
}

const patterns = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  diagonal: 'Diagonal',
  corners: 'Four Corners',
  square: 'Square',
  x: 'Letter X',
  t: 'Letter T',
  l: 'Letter L',
  z: 'Letter Z',
  full: 'Full Card (Blockout)'
};

function winningLines(pattern) {
  const seq = Array.from({ length: 5 }, (_, i) => i);
  const idx = (r, c) => r * 5 + c;
  const row = r => seq.map(c => idx(r, c));
  const col = c => seq.map(r => idx(r, c));
  const unique = a => [...new Set(a)];

  switch (pattern) {
    case 'horizontal':
      return seq.map(row);
    case 'vertical':
      return seq.map(col);
    case 'diagonal':
      return [[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]];
    case 'corners':
      return [[0, 4, 20, 24]];
    case 'square':
      return [unique([...row(0), ...row(4), ...col(0), ...col(4)])];
    case 'x':
      return [unique([0, 6, 12, 18, 24, 4, 8, 16, 20])];
    case 't':
      return [unique([...row(0), ...col(2)])];
    case 'l':
      return [unique([...col(0), ...row(4)])];
    case 'z':
      return [unique([...row(0), 4, 8, 12, 16, 20, ...row(4)])];
    case 'full':
      return [Array.from({ length: 25 }, (_, i) => i)];
    default:
      return [];
  }
}

function wins(a, marked, pattern) {
  const hit = i => a[i] === 0 || marked.includes(a[i]);
  return winningLines(pattern).some(line => line.every(hit));
}

function reply(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function view(r, p, host) {
  return {
    code: r.code,
    round: r.round,
    pattern: r.pattern,
    status: r.status,
    called: r.called,
    players: host
      ? [...r.players.values()].map(x => ({ name: x.name }))
      : undefined,
    playerCount: r.players.size,
    claims: r.claims,
    card: p?.card,
    marked: p?.marked,
    name: p?.name,
    claimed: p?.claimed
  };
}

const server = http.createServer(async (req, res) => {
  try {
    let url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(__dirname + '/index.html'));
    }

    if (req.method !== 'POST' || url.pathname !== '/api') {
      return reply(res, 404, { error: 'Not found' });
    }

    let body = '';

    for await (const chunk of req) {
      body += chunk;
      if (body.length > 5000) {
        return reply(res, 413, { error: 'Too large' });
      }
    }

    let b = JSON.parse(body);
    let r = rooms.get(String(b.code || '').toUpperCase());
    let fail = msg => reply(res, 400, { error: msg });

    if (b.action === 'create') {
      if (rooms.size >= 500) return fail('Room limit reached');

      let code;

      do {
        code = Array.from(
          { length: 6 },
          () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[
            crypto.randomInt('ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.length)
          ]
        ).join('');
      } while (rooms.has(code));

      let host = token();

      r = {
        code,
        host,
        round: 1,
        pattern: 'horizontal',
        status: 'waiting',
        called: [],
        players: new Map(),
        claims: [],
        updated: Date.now()
      };

      rooms.set(code, r);

      return reply(res, 200, {
        code,
        token: host,
        role: 'host',
        state: view(r, null, true)
      });
    }

    if (!r) return fail('Room not found');

    r.updated = Date.now();

    if (b.action === 'join') {
      if (r.status !== 'waiting') {
        return fail('Wait for the host to start a new round.');
      }

      let name = String(b.name || '').trim().slice(0, 24);
      if (!name) return fail('Enter a nickname');
      if (r.players.size >= 100) return fail('Room is full');

      let t = token();
      let p = {
        name,
        card: card(),
        marked: [0],
        claimed: false
      };

      r.players.set(t, p);

      return reply(res, 200, {
        code: r.code,
        token: t,
        role: 'player',
        state: view(r, p, false)
      });
    }

    let host = b.token === r.host;
    let p = r.players.get(b.token);

    if (!host && !p) {
      return reply(res, 403, { error: 'Invalid session' });
    }

    if (b.action === 'state') {
      return reply(res, 200, { state: view(r, p, host) });
    }

    // PLAYER: Manually mark or unmark a called number.
    if (b.action === 'mark' && p) {
      if (r.status !== 'active') return fail('Round is not active');

      let n = Number(b.number);

      if (!p.card.includes(n) || !r.called.includes(n)) {
        return fail('Hindi pa tinatawag ang numerong ito.');
      }

      if (p.marked.includes(n)) {
        p.marked = p.marked.filter(x => x !== n);
      } else {
        p.marked.push(n);
      }

      return reply(res, 200, { state: view(r, p, false) });
    }

    // PLAYER: Claim Bingo using manually marked numbers.
    if (b.action === 'claim' && p) {
      if (r.status !== 'active') return fail('Round is not active');

      if (!wins(p.card, p.marked, r.pattern)) {
        return fail('Hindi pa kumpleto ang winning pattern.');
      }

      if (!p.claimed) {
        p.claimed = true;
        r.claims.push(p.name);
        r.status = 'ended';
      }

      return reply(res, 200, { state: view(r, p, false) });
    }

    if (!host) {
      return reply(res, 403, { error: 'Host only' });
    }

    if (b.action === 'pattern' && r.status === 'waiting' && Object.hasOwn(patterns, b.pattern)) {
      r.pattern = b.pattern;
    } else if (b.action === 'start' && r.status === 'waiting') {
      r.status = 'active';
    } else if (b.action === 'draw' && r.status === 'active') {
      let left = Array.from({ length: 75 }, (_, i) => i + 1)
        .filter(n => !r.called.includes(n));

      if (left.length) {
        r.called.push(left[crypto.randomInt(left.length)]);
      }

      if (r.called.length === 75) {
        r.status = 'ended';
      }
    } else if (b.action === 'end' && r.status === 'active') {
      r.status = 'ended';
    } else if (b.action === 'new') {
      r.round++;
      r.called = [];
      r.claims = [];
      r.status = 'waiting';

      for (let player of r.players.values()) {
        player.card = card();
        player.marked = [0];
        player.claimed = false;
      }
    } else {
      return fail('Action not available');
    }

    return reply(res, 200, { state: view(r, null, true) });

  } catch (e) {
    reply(res, 400, { error: 'Invalid request' });
  }
});

setInterval(() => {
  for (let [k, r] of rooms) {
    if (Date.now() - r.updated > 86400000) {
      rooms.delete(k);
    }
  }
}, 3600000).unref();

server.listen(process.env.PORT || 3000, '0.0.0.0', () => {
  console.log('Bingo running on port ' + (process.env.PORT || 3000));
});
