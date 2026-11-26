import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

import runtimeErrorOverlay from '@replit/vite-plugin-runtime-error-modal';

const workspaceRoot = path.resolve(import.meta.dirname, '../..');

export default defineConfig(async ({ mode }) => {
  const localEnvPath = path.join(workspaceRoot, '.env');
  if (
    mode === 'development' &&
    process.env.REPL_ID === undefined &&
    existsSync(localEnvPath)
  ) {
    Object.assign(process.env, parseEnv(readFileSync(localEnvPath, 'utf8')));
  }
  const env = loadEnv(mode, workspaceRoot, '');
  const rawPort =
    process.env.VITE_PORT ??
    env.VITE_PORT ??
    process.env.PORT ??
    env.PORT ??
    '5173';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid VITE_PORT value: "${rawPort}"`);
  }

  const basePath = process.env.BASE_PATH ?? env.BASE_PATH ?? '/';
  const apiServerUrl =
    process.env.API_SERVER_URL ?? env.API_SERVER_URL ?? 'http://127.0.0.1:5000';

  return {
    base: basePath,
    envDir: workspaceRoot,
    plugins: [
      react(),
      tailwindcss(),
      runtimeErrorOverlay(),
      ...(process.env.NODE_ENV !== 'production' &&
      process.env.REPL_ID !== undefined
        ? [
            await import('@replit/vite-plugin-cartographer').then((m) =>
              m.cartographer({
                root: path.resolve(import.meta.dirname, '..'),
              }),
            ),
            await import('@replit/vite-plugin-dev-banner').then((m) =>
              m.devBanner(),
            ),
          ]
        : []),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
        '@assets': path.resolve(
          import.meta.dirname,
          '..',
          '..',
          'attached_assets',
        ),
      },
      dedupe: ['react', 'react-dom'],
    },
    root: path.resolve(import.meta.dirname),
    build: {
      outDir: path.resolve(import.meta.dirname, 'dist/public'),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('@clerk')) return 'clerk';
            if (id.includes('react-icons')) return 'icons';
            if (id.includes('framer-motion')) return 'motion';
            if (id.includes('@tanstack')) return 'query';
            if (id.includes('wouter')) return 'router';
            return 'vendor';
          },
        },
      },
    },
    server: {
      port,
      strictPort: true,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy: {
        '/api': {
          target: apiServerUrl,
          changeOrigin: true,
        },
      },
      fs: {
        strict: true,
      },
    },
    preview: {
      port,
      host: '0.0.0.0',
      allowedHosts: true,
    },
  };
});
