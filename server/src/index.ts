import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { DEFAULT_SERVER_PORT, PROTOCOL_VERSION, WS_PATH } from '@empire/shared';
import { GameServer, MAX_MESSAGE_BYTES } from './GameServer.js';
import { log } from './log.js';

const PORT = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const HOST = process.env.HOST ?? '0.0.0.0';

// Plain HTTP server: serves a health check, and WebSocket upgrades on WS_PATH.
const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        protocol: PROTOCOL_VERSION,
        phase: game.currentPhase,
        players: game.playerCount,
        tick: game.currentTick,
      }),
    );
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

const wss = new WebSocketServer({ server: http, path: WS_PATH, maxPayload: MAX_MESSAGE_BYTES });
const game = new GameServer(wss);
game.start();

http.listen(PORT, HOST, () => {
  log.info(`Listening on http://${HOST}:${PORT} (WebSocket path ${WS_PATH})`);
});

function shutdown(signal: string): void {
  log.info(`${signal} received, shutting down`);
  game.stop();
  wss.close();
  http.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
