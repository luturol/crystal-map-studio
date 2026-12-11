import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs let one build run at any path, including GitHub Pages.
  base: './',
  plugins: [react()],
  // Keep in sync with docs/DEVELOPMENT.md, "Browser compatibility".
  build: { target: ['chrome123', 'edge123', 'firefox121', 'safari17.5'] },
});
