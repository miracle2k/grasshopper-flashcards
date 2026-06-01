import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  // Stage deploy serves the app under /grasshopper-flashcards/ on
  // stage.elsdoerfer.com (the extras nginx maps directories under that
  // subpath). Setting `base` makes Vite emit asset URLs relative to it.
  // For other targets (Netlify root, local dev) flip back to '/'.
  base: '/grasshopper-flashcards/',
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
