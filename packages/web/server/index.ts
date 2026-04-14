import express from 'express';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { mountRoutes } from './adapter.js';

import '../api/src/functions/health.js';
import '../api/src/functions/converse.js';
import '../api/src/functions/generate.js';
import '../api/src/functions/action.js';
import '../api/src/functions/playground.js';
import '../api/src/functions/llm-config.js';
import '../api/src/functions/inspirations.js';
import '../api/src/functions/widget-inspirations.js';
import '../api/src/functions/arm-proxy.js';
import '../api/src/functions/github-proxy.js';
import '../api/src/functions/github-oauth.js';
import '../api/src/functions/pricing-proxy.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT ?? '4280', 10);
const DEV = process.env.DEV_MODE === 'true';
const VITE_PORT = parseInt(process.env.VITE_PORT ?? '5173', 10);

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://unpkg.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "connect-src 'self' https://*.openai.azure.com https://*.services.ai.azure.com https://*.inference.ai.azure.com https://login.microsoftonline.com https://github.com ws://localhost:*",
    "font-src 'self' data:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
};

async function main() {
  const server = express();

  server.use((_req, res, next) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(key, value);
    }
    next();
  });

  server.use(express.raw({ type: '*/*', limit: '10mb' }));

  mountRoutes(server);

  if (DEV) {
    const viteTarget = `http://localhost:${VITE_PORT}`;
    const proxy = createProxyMiddleware({
      target: viteTarget,
      changeOrigin: true,
      ws: true,
    });
    server.use(proxy);
    console.log(`Dev mode: proxying frontend → ${viteTarget}`);
  } else {
    const distDir = process.env.DIST_DIR ?? join(__dirname, '../../dist');

    server.use(express.static(distDir, {
      index: 'index.html',
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));

    server.get('/{*path}', (_req, res) => {
      res.sendFile(join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kickstart server listening on http://0.0.0.0:${PORT}${DEV ? ' (dev)' : ''}`);
  });
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
