import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Adds a Content-Security-Policy to the production HTML only.
 *
 * It lives here instead of index.html so the dev server keeps working: HMR
 * needs a websocket and the React refresh preamble is an inline script. The
 * production bundle needs neither, so shipped pages get a strict policy that
 * only allows this origin plus the two GitHub hosts the circuit catalog uses.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.github.com https://raw.githubusercontent.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  return {
    name: 'inject-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
        // `charset` has to stay the first meta tag, so the policy goes right after it.
        if (html.includes('<meta charset="UTF-8" />')) {
          return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${tag}`);
        }
        return html.replace('<head>', `<head>\n    ${tag}`);
      },
    },
  };
}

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
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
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
