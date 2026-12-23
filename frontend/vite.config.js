import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The backend allows this address in development.
  server: { port: 8080 },
  build: { outDir: '../dist', emptyOutDir: true },
});
