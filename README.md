# Bingo – Play Together

A real-time, multiplayer 75-ball bingo web app. Requires Node.js 18 or newer. No npm packages needed.

## Run locally

From this folder run `node server.js`, then open http://localhost:3000. The host creates a room, shares its join link, waits for players, starts the round and draws balls. Players receive automatically marked cards and can claim a win. A completed horizontal, vertical or diagonal line (including the free center) wins; the first valid claim ends the round. New round regenerates cards for existing players. Projector view shows the board and lets the host draw.

## Online / multiple devices

Deploy the entire folder to a Node.js hosting service supporting a persistent process. Start command: `node server.js`. The app listens on the host's PORT environment variable, default 3000. Open the public HTTPS URL and share the join link. For local Wi-Fi testing, use the host computer's LAN IP and port 3000 instead of localhost, and allow the port through the firewall. The server must remain running. Static-only hosting cannot run multiplayer rooms.

Rooms are stored in server memory, expire after 24 hours of inactivity, and reset on restart. Host and player sessions are stored in browser sessionStorage. Use HTTPS for public deployment. This is a lightweight prototype, not a hardened production service; add persistent storage, rate limits and abuse protection before public use.
