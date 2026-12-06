import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Use a relative base ('./') unconditionally.
//
// The production build is served from different locations:
//   - GitHub Pages project site: https://<user>.github.io/<repo>/  (sub-path)
//   - Vercel / Netlify / local preview: served from the domain root
//
// The previous config picked an absolute base (`/track-json-builder/`)
// only when `GITHUB_ACTIONS` was set, and `/` otherwise. Any build
// produced outside GitHub Actions (locally, in CI preview, by hand)
// therefore emitted `<script src="/assets/...">`, which 404s under the
// Pages sub-path — the browser got index.html but no JS/CSS, leaving a
// blank white page.
//
// With './' the emitted asset URLs are relative to index.html, so the
// same `dist/` works at the root AND under any sub-path. This app has
// no client-side router with nested routes, so relative assets are safe.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    strictPort: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
});
