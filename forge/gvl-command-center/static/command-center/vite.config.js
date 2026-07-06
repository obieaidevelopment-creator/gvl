import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' => relative asset paths, required for Forge static hosting.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Split the heavy, rarely-changing vendors out of the app chunk so they cache
        // independently across deploys (recharts alone is the bulk of the old ~956 kB bundle).
        manualChunks: {
          react: ['react', 'react-dom'],
          recharts: ['recharts'],
        },
      },
    },
  },
});
