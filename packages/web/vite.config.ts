import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

const VITE_ENV_KEYS = [
  'VITE_AZURE_CLIENT_ID',
  'VITE_AZURE_TENANT_ID',
  'VITE_GITHUB_CLIENT_ID',
];

const envDefines: Record<string, string> = {};
for (const key of VITE_ENV_KEYS) {
  if (process.env[key]) {
    envDefines[`import.meta.env.${key}`] = JSON.stringify(process.env[key]);
  }
}

export default defineConfig({
  plugins: [react()],
  define: envDefines,
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4280',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
  json: {
    stringify: true,
  },
});
