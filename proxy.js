// Front proxy for the Shadow Heist game server.
// - Serves the Godot web export from /site over HTTP
// - Answers Render health checks
// - Routes WebSocket connections to per-room Godot dedicated servers:
//     wss://host/room/CREW42  ->  a headless Godot instance for room CREW42
//   Rooms are started on demand and stopped when idle.
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 8080;
const SITE_DIR = process.env.SITE_DIR || '/site';
const WEBSITE_DIR = process.env.WEBSITE_DIR || '/website';
const GAME_DIR = process.env.GAME_DIR || '/game';
const GODOT_BIN = process.env.GODOT_BIN || '/game/godot';
const MAX_ROOMS = parseInt(process.env.MAX_ROOMS || '2', 10);
const ROOM_IDLE_MS = parseInt(process.env.ROOM_IDLE_MS || '120000', 10);
const BASE_GAME_PORT = parseInt(process.env.BASE_GAME_PORT || '9991', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8'
};

// ---------------------------------------------------------------- rooms
const rooms = new Map(); // code -> { code, port, proc, clients, idleTimer }
let nextPort = BASE_GAME_PORT;

function stopRoom(room) {
  if (rooms.get(room.code) !== room) return;
  rooms.delete(room.code);
  try { room.proc.kill(); } catch (e) {}
  console.log(`room ${room.code} stopped (rooms: ${rooms.size})`);
}

function startRoom(code) {
  if (rooms.size >= MAX_ROOMS) return null;
  const port = nextPort++;
  const proc = spawn(GODOT_BIN, ['--headless', '--path', GAME_DIR, '--', '--server'], {
    env: Object.assign({}, process.env, { GAME_PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  proc.stdout.on('data', (d) => process.stdout.write(`[${code}] ${d}`));
  proc.stderr.on('data', (d) => process.stdout.write(`[${code}] ${d}`));
  const room = { code, port, proc, clients: 0, idleTimer: null };
  proc.on('exit', () => {
    if (rooms.get(code) === room) rooms.delete(code);
    console.log(`room ${code} process exited`);
  });
  rooms.set(code, room);
  console.log(`room ${code} started on port ${port} (rooms: ${rooms.size}/${MAX_ROOMS})`);
  return room;
}

function getRoom(code) {
  let room = rooms.get(code);
  if (room) {
    if (room.idleTimer) { clearTimeout(room.idleTimer); room.idleTimer = null; }
    return room;
  }
  return startRoom(code);
}

// ---------------------------------------------------------------- HTTP site
// "/" serves the website; "/game/*" serves the Godot web export.
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', rooms: rooms.size }));
  }
  let rootDir = WEBSITE_DIR;
  let rel = urlPath;
  if (urlPath === '/game' || urlPath.startsWith('/game/')) {
    rootDir = SITE_DIR;
    rel = urlPath.slice('/game'.length) || '/';
  }
  let filePath = path.normalize(path.join(rootDir, rel));
  if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    if (fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch (e) {
    if (rel === '/') filePath = path.join(rootDir, 'index.html');
    else if (!path.extname(filePath)) filePath = filePath + '.html';
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

// ------------------------------------------------------- WebSocket routing
server.on('upgrade', (req, socket, head) => {
  const m = (req.url || '/').match(/^\/room\/([A-Za-z0-9_-]{1,16})/);
  const code = m ? m[1].toUpperCase() : 'MAIN';
  const room = getRoom(code);
  if (!room) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain\r\n\r\nAll rooms are busy. Try again in a minute.');
    return socket.destroy();
  }
  room.clients++;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    room.clients--;
    if (room.clients <= 0) {
      room.idleTimer = setTimeout(() => stopRoom(room), ROOM_IDLE_MS);
    }
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
  socket.on('end', cleanup);

  let attempt = 0;
  const connectUpstream = () => {
    if (cleaned) return;
    const upstream = net.connect(room.port, '127.0.0.1');
    upstream.once('connect', () => {
      let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      raw += '\r\n';
      upstream.write(raw);
      if (head && head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
      upstream.on('close', cleanup);
      upstream.on('error', cleanup);
    });
    upstream.on('error', () => {
      upstream.destroy();
      if (attempt++ < 240) setTimeout(connectUpstream, 250);
      else socket.destroy();
    });
  };
  connectUpstream();
});

server.listen(PORT, () => {
  console.log(`proxy listening on ${PORT} - site + rooms (max ${MAX_ROOMS})`);
});
