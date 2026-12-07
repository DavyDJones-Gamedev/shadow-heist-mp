// Shadow Heist JSON lobby server (Godot WebSocketPeer + Render)
"use strict";

const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");
const PORT = Number(process.env.PORT || 8080);
const MAX_PLAYERS = 4;

const rooms = new Map();
const clients = new Map();

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  } while (rooms.has(code));
  return code;
}
function roomView(room) {
  return {
    code: room.code,
    ownerId: room.ownerId,
    state: room.state,
    players: room.players.map(p => ({
      playerId: p.playerId,
      id: p.playerId,
      name: p.name
    }))
  };
}
function broadcastRoom(room, type = "room_updated") {
  const payload = { type, room: roomView(room) };
  for (const p of room.players) send(p.ws, payload);
}
function removeFromRoom(client) {
  if (!client || !client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  room.players = room.players.filter(p => p.playerId !== client.id);
  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.ownerId === client.id) room.ownerId = room.players[0].playerId;
  broadcastRoom(room);
}
function fail(ws, message) {
  send(ws, { type: "error", message });
}

const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({
      status: "ok",
      activeRooms: rooms.size,
      connectedClients: clients.size
    }));
  }
  if (req.url === "/" || req.url === "/status") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("Shadow Heist Multiplayer Server is running");
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

const wss = new WebSocketServer({ server });

wss.on("connection", ws => {
  const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const client = { id, ws, name: "Player", roomCode: null };
  clients.set(id, client);
  send(ws, { type: "connected", playerId: id });

  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); }
    catch { return fail(ws, "Invalid JSON message"); }

    switch (msg.type) {
      case "set_name": {
        const name = String(msg.name || "Player").trim().slice(0, 20) || "Player";
        client.name = name;
        const room = rooms.get(client.roomCode);
        if (room) {
          const player = room.players.find(p => p.playerId === id);
          if (player) player.name = name;
          broadcastRoom(room);
        }
        break;
      }
      case "create_room": {
        removeFromRoom(client);
        const code = makeCode();
        const room = {
          code,
          ownerId: id,
          state: "waiting",
          players: [{ playerId: id, name: client.name, ws }]
        };
        rooms.set(code, room);
        client.roomCode = code;
        send(ws, { type: "room_created", room: roomView(room) });
        break;
      }
      case "join_room": {
        const code = String(msg.code || "").trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) return fail(ws, "Room not found. Check the code.");
        if (room.players.length >= MAX_PLAYERS) return fail(ws, "Room is full.");
        if (room.state !== "waiting") return fail(ws, "Match has already started.");
        removeFromRoom(client);
        room.players.push({ playerId: id, name: client.name, ws });
        client.roomCode = code;
        broadcastRoom(room);
        break;
      }
      case "start_match": {
        const room = rooms.get(client.roomCode);
        if (!room) return fail(ws, "You are not in a room.");
        if (room.ownerId !== id) return fail(ws, "Only the room owner can start the match.");
        if (room.players.length < 2) return fail(ws, "At least 2 players are required.");
        room.state = "starting";
        broadcastRoom(room);
        break;
      }
      case "leave_room": {
        const room = rooms.get(client.roomCode);
        removeFromRoom(client);
        if (room) broadcastRoom(room);
        send(ws, { type: "left_room" });
        break;
      }
      default:
        fail(ws, `Unknown message type: ${String(msg.type || "")}`);
    }
  });

  ws.on("close", () => {
    removeFromRoom(client);
    clients.delete(id);
  });
  ws.on("error", () => {
    removeFromRoom(client);
    clients.delete(id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SHADOW_HEIST_JSON_LOBBY_READY port=${PORT}`);
});
