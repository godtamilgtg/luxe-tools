import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Strict CSP is injected only into the production build; dev needs Vite's inline HMR scripts.
const csp = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:",
  "font-src 'self'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'"
].join('; ');

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'luxe-csp',
      apply: 'build',
      transformIndexHtml: (html) =>
        html.replace('</title>', `</title>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    }
  ],
  build: { outDir: 'dist-renderer', emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: { include: ['test/**/*.test.ts'], environment: 'node' }
});
