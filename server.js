// Shadow Heist online lobby server
// Implements the JSON lobby protocol used by main.gd (Godot web build):
//   client -> server: set_name, create_room, join_room, start_match, leave_room
//   server -> client: connected, room_created, room_updated, error, left_room
const WebSocket = require('ws');
const http = require('http');

const PORT = process.env.PORT || 8080;

// ---------- HTTP (health check for Render) ----------
const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', activeRooms: rooms.size }));
  } else if (path === '/' || path === '/status') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Shadow Heist Multiplayer Server is running');
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

// ---------- Lobby state ----------
const wss = new WebSocket.Server({ server });
const rooms = new Map();   // code -> { code, ownerId, state, players: [playerId] }
const players = new Map();  // playerId -> { id, name, ws, roomCode }

let nextPlayer = 1;

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function roomSnapshot(room) {
  return {
    code: room.code,
    ownerId: room.ownerId,
    state: room.state,
    players: room.players.map((id) => {
      const p = players.get(id);
      return { id, name: p ? p.name : 'Player', isOwner: id === room.ownerId };
    }),
  };
}

function send(player, data) {
  if (player && player.ws.readyState === WebSocket.OPEN) {
    player.ws.send(JSON.stringify(data));
  }
}

function broadcastRoom(room, kind) {
  const snap = roomSnapshot(room);
  for (const id of room.players) {
    send(players.get(id), { type: kind, room: snap });
  }
}

function leaveRoom(player) {
  if (!player.roomCode) return false;
  const room = rooms.get(player.roomCode);
  player.roomCode = null;
  if (!room) return true;
  room.players = room.players.filter((id) => id !== player.id);
  if (room.players.length === 0) {
    rooms.delete(room.code);
  } else {
    if (room.ownerId === player.id) room.ownerId = room.players[0];
    broadcastRoom(room, 'room_updated');
  }
  return true;
}

// ---------- WebSocket handling ----------
wss.on('connection', (ws) => {
  const id = 'p' + nextPlayer++;
  const player = { id, name: 'Player', ws, roomCode: null };
  players.set(id, player);
  send(player, { type: 'connected', playerId: id });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return send(player, { type: 'error', message: 'Invalid message.' });
    }
    const kind = String(msg.type || '');
    if (kind === 'set_name') {
      const name = String(msg.name || '').trim().slice(0, 24);
      player.name = name || 'Player';
      if (player.roomCode) {
        const room = rooms.get(player.roomCode);
        if (room) broadcastRoom(room, 'room_updated');
      }
    } else if (kind === 'create_room') {
      if (player.roomCode) return send(player, { type: 'error', message: 'You are already in a room.' });
      const code = makeRoomCode();
      const room = { code, ownerId: player.id, state: 'lobby', players: [player.id] };
      rooms.set(code, room);
      player.roomCode = code;
      send(player, { type: 'room_created', room: roomSnapshot(room) });
    } else if (kind === 'join_room') {
      if (player.roomCode) return send(player, { type: 'error', message: 'You are already in a room.' });
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(player, { type: 'error', message: 'Room not found. Check the code.' });
      if (room.players.length >= 4) return send(player, { type: 'error', message: 'Room is full (4/4).' });
      room.players.push(player.id);
      player.roomCode = code;
      broadcastRoom(room, 'room_updated');
    } else if (kind === 'start_match') {
      const room = rooms.get(player.roomCode);
      if (!room) return send(player, { type: 'error', message: 'You are not in a room.' });
      if (room.ownerId !== player.id) return send(player, { type: 'error', message: 'Only the host can start.' });
      room.state = 'playing';
      broadcastRoom(room, 'room_updated');
    } else if (kind === 'leave_room') {
      leaveRoom(player);
      send(player, { type: 'left_room' });
    }
  });

  ws.on('close', () => {
    leaveRoom(player);
    players.delete(id);
  });

  ws.on('error', () => {});
});

server.listen(PORT, () => {
  console.log('Shadow Heist lobby server listening on port ' + PORT);
});
