import { defineConfig } from 'vite';


// Fixtures live in ../_fixtures (shared by every proposal): allow the dev server to read them.
export default defineConfig({
  plugins: [],
  server: { port: 5205, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 5205, strictPort: true },
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
