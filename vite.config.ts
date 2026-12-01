import { defineConfig, Plugin } from 'vite';
import path from 'path';
import { MultiplayerServer } from './server/multiplayerServer';
import { handleAuthRequest, isAuthRequest } from './server/auth/httpApi';
import { runMigrations } from './server/migrations';
import { loadEnvFiles } from './server/env';

loadEnvFiles();

function multiplayerPlugin(): Plugin {
  let mpServer: MultiplayerServer | null = null;
  return {
    name: 'kerajaan-multiplayer',
    configureServer(server) {
      if (!server.httpServer) return;
      mpServer = new MultiplayerServer({ noServer: true });

      server.httpServer.on('upgrade', (req, socket, head) => {
        if (req.url?.startsWith('/ws')) {
          mpServer!.wss.handleUpgrade(req, socket, head, (ws) => {
            mpServer!.wss.emit('connection', ws, req);
          });
        }
      });

      server.middlewares.use((req, res, next) => {
        if (isAuthRequest(req)) {
          void handleAuthRequest(req, res);
          return;
        }
        next();
      });

      runMigrations()
        .then(() => console.log('🗄  Database migrations up to date'))
        .catch((err: Error) => {
          console.error('⚠️  Postgres unavailable; guests can still explore.');
          console.error(`   ${err.message}`);
        });

      console.log('⚜ Kerajaan Multiplayer WebSocket engine attached on /ws');
      console.log('🔐 Auth API attached on /api/auth');
    },
  };
}

export default defineConfig({
  plugins: [multiplayerPlugin()],
  server: {
    port: 3000,
    host: true,
    fs: {
      allow: ['.'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
