import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  // Relative so the same build works at any path: the dev server at
  // localhost:8000/ and GitHub Pages at /peirce-chronology/.
  base: './',
  server: { port: 8000, strictPort: true },
  preview: { port: 8000, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true },
})
