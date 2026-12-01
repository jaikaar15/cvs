import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: false,
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
  build: { outDir: 'research-dist', rollupOptions: { input: 'research/xg/index.html' } },
});
