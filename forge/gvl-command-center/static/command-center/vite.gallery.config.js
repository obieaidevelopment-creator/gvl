import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Visual-gate gallery build (spec §7). Renders the REAL console + all 12 gadget Views/Edits with
// static fixtures so the orchestrator can screenshot and diff against design-mockups/command-center-v1.html.
//
// The ONLY difference from the product build is the @forge/bridge alias → gallery/forge-bridge-mock.js.
// That alias is deliberately isolated to THIS config so it can never leak into the console
// (vite.config.js), gadget (vite.gadget.config.js), or test (vitest.config.js) builds.
//
// root:'gallery' → `vite` dev serves gallery/index.html at /, and both the config `outDir` and the
// CLI `--outDir dist-gallery` (build:gallery script) resolve RELATIVE TO root, i.e. to
// static/command-center/gallery/dist-gallery. base:'./' keeps assets relative so the built
// index.html opens standalone for headless screenshotting.
const bridgeMock = fileURLToPath(new URL('./gallery/forge-bridge-mock.js', import.meta.url));

export default defineConfig({
  plugins: [react()],
  root: 'gallery',
  base: './',
  resolve: {
    alias: {
      '@forge/bridge': bridgeMock,
    },
  },
  build: {
    outDir: 'dist-gallery',
    emptyOutDir: true,
  },
});
