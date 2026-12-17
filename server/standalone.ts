import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { KlinerekApiRouter } from './api.ts';

const PORT = Number(process.env.PORT ?? 4174);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const apiRouter = new KlinerekApiRouter();

const server = http.createServer(async (req, res) => {
  const handled = await apiRouter.handle(req, res);
  if (handled) return;

  const url = new URL(req.url ?? '/', 'http://localhost');
  let targetPath = path.join(DIST_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!targetPath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    targetPath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(targetPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Brak zbudowanej aplikacji w dist/. Uruchom: npm run build');
    return;
  }

  const ext = path.extname(targetPath);
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(targetPath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Klinerek – Domy działa pod adresem http://localhost:${PORT}`);
});
