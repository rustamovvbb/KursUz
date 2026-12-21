import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Относительные пути одинаково работают в корне и в /имя-репозитория/.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'docs', emptyOutDir: true },
  server: { host: 'localhost', port: 5173 },
})
