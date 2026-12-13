import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => {
  const standalone = mode === 'offline'
  return {
    plugins: [react(), standalone && viteSingleFile()],
    build: {
      target: 'chrome90',
      outDir: standalone ? 'offline' : 'dist',
      assetsInlineLimit: standalone ? 1_000_000 : 0,
    },
  }
})
