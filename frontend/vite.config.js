import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the React app proxies /api to the PHP server, so cookies are same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } },
  },
});
