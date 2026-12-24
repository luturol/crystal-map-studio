import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Only the app's own files may run or load, and nothing may be sent anywhere. Not while
 * developing, since Vite needs inline scripts and a connection to its server.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  // Relative asset URLs let one build run at any path, including GitHub Pages.
  base: './',
  plugins: [react(), contentSecurityPolicy],
  // Keep in sync with docs/DEVELOPMENT.md, "Browser compatibility".
  build: { target: ['chrome123', 'edge123', 'firefox121', 'safari17.5'] },
});
