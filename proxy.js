// Tiny front proxy: answers Render health checks over HTTP and forwards
// WebSocket upgrades to the Godot dedicated server on 127.0.0.1:GAME_PORT.
const http = require('http');
const net = require('net');

const PORT = process.env.PORT || 8080;
const GAME_PORT = process.env.GAME_PORT || 9999;

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
  } else if (path === '/' || path === '/status') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Shadow Heist game server is running');
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(GAME_PORT, '127.0.0.1', () => {
    let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    raw += '\r\n';
    upstream.write(raw);
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(PORT, () => {
  console.log(`proxy listening on ${PORT}, forwarding websockets to ${GAME_PORT}`);
});
