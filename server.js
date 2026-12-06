const WebSocket = require('ws');
const http = require('http');

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', activeRooms: 0 }));
  } else if (req.url === '/' || req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Shadow Heist Multiplayer Server is running');
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

const wss = new WebSocket.Server({ server });

const rooms = new Map();

wss.on('connection', function connection(ws) {
  const playerId = 'player_' + Math.random().toString(36).substr(2, 9);

  ws.on('message', function incoming(message) {
    try {
      const data = JSON.parse(message);
      if (data.type === 'join_room') {
        let roomData = rooms.get(data.room);
        if (!roomData) {
          roomData = { id: data.room, players: new Map(), mode: 1, mission: 0, started: false };
          rooms.set(data.room, roomData);
        }
        roomData.players.set(playerId, { ws, team: roomData.players.size % 2, ready: false });

        ws.send(JSON.stringify({
          type: 'join_response',
          room: data.room,
          self: { team: roomData.players.size % 2 },
          players: Array.from(roomData.players.values()).map(function(p) { return { team: p.team }; })
        }));

        roomData.players.forEach(function(p, pid) {
          if (pid !== playerId && p.ws.readyState === WebSocket.OPEN) {
            p.ws.send(JSON.stringify({
              type: 'player_joined',
              playerId: playerId,
              team: roomData.players.size % 2
            }));
          }
        });
      }
    } catch (e) {
      console.log('Error: ' + e.message);
    }
  });

  ws.on('close', function() {
    for (const [roomKey, roomData] of rooms.entries()) {
      roomData.players.delete(playerId);
      if (roomData.players.size === 0) {
        rooms.delete(roomKey);
      }
    }
  });
});

server.listen(8080, function() {
  console.log('Shadow Heist WebSocket server started on port 8080');
});

console.log('Server initialization complete');
