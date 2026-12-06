import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages serves the project site from a sub-path:
// https://<user>.github.io/<repo>/ — so production builds running in
// GitHub Actions must be emitted with a matching `base`. Other hosts
// (Vercel, Netlify, local preview) keep the default root base.
const isGitHubActions = Boolean(process.env.GITHUB_ACTIONS);
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'track-json-builder';
const base = isGitHubActions ? `/${repoName}/` : '/';

export default defineConfig({
  base,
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
