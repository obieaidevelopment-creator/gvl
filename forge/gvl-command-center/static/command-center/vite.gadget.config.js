import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Separate build for the dashboard-gadget bundle. The legacy console build (vite.config.js)
// is untracked and independent; this one is self-contained and tracked. The gadget entry
// lives in its own root (src/gadgets/index.html) so Forge gets an index.html at the resource
// root (static/command-center/dist-gadget) without colliding with the console's root entry.
// src/gadgets/main.jsx branches view/edit on the Forge context.
export default defineConfig({
  plugins: [react()],
  root: 'src/gadgets',
  base: './',
  build: {
    outDir: '../../dist-gadget',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Same vendor split as the console build — recharts + react cache independently of the
        // per-gadget app code, which changes far more often than the charting library.
        manualChunks: {
          react: ['react', 'react-dom'],
          recharts: ['recharts'],
        },
      },
    },
  },
});
