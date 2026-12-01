import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { MultiplayerServer } from './multiplayerServer';
import { handleAuthRequest, isAuthRequest } from './auth/httpApi';
import { closePool } from './db';
import { runMigrations } from './migrations';
import { loadEnvFiles } from './env';

loadEnvFiles();

const PORT = parseInt(process.env.PORT || '3030', 10);

const gameServer = new MultiplayerServer({ noServer: true });

const httpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
  if (isAuthRequest(req)) {
    void handleAuthRequest(req, res);
    return;
  }
  if (req.url === '/health') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: 'not_found' }));
});

httpServer.on('upgrade', (req, socket, head) => {
  if (req.url?.startsWith('/ws')) {
    gameServer.wss.handleUpgrade(req, socket, head, (ws) => {
      gameServer.wss.emit('connection', ws, req);
    });
    return;
  }
  socket.destroy();
});

httpServer.listen(PORT, () => {
  console.log('====================================================');
  console.log(`⚜  Kerajaan Multiplayer Server ⚜`);
  console.log(`📡 Local Port: http://localhost:${PORT}`);
  console.log(`🔐 Auth API:   http://localhost:${PORT}/api/auth`);
  console.log(`🌐 Cloudflare Tunnel: https://empire.ahadiihsan.com`);
  console.log(`⚡ WebSocket URL: wss://empire.ahadiihsan.com/ws`);
  console.log('====================================================');
});

runMigrations()
  .then(() => console.log('🗄  Database migrations up to date'))
  .catch((err: Error) => {
    console.error('⚠️  Postgres unavailable; only guest play is enabled.');
    console.error(`   ${err.message}`);
    console.error('   Set DATABASE_URL and restart to enable accounts.');
  });

let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n🛑 Shutting down Kerajaan Game Server...');
  gameServer.stop();
  httpServer.close();
  await closePool().catch(() => undefined);
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
