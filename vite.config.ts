import { defineConfig } from 'vite';
import { onlineSignaling } from './online-signaling.ts';
import { configureLan } from './lan-discovery.ts';
export default defineConfig(({ mode }) => ({
  publicDir: mode === 'shared' ? false : 'public',
  build: { outDir: mode === 'shared' ? 'dist-shared' : 'dist' },
  plugins: [onlineSignaling(), { name: 'cvs-lan', configureServer: configureLan }],
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
}));
