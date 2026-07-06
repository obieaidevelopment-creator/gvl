import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' => relative asset paths, required for Forge static hosting.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
