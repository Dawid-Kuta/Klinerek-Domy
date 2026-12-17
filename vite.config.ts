import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { KlinerekApiRouter } from './server/api.ts';

function klinerekLocalApiPlugin(): Plugin {
  let router: KlinerekApiRouter | null = null;
  const getRouter = () => {
    if (!router) {
      router = new KlinerekApiRouter();
    }
    return router;
  };

  return {
    name: 'klinerek-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const handled = await getRouter().handle(req, res);
        if (!handled) {
          next();
        }
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const handled = await getRouter().handle(req, res);
        if (!handled) {
          next();
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), klinerekLocalApiPlugin()],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
  },
});
