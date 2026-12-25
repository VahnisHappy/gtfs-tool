/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    setupFiles: ['src/test/setup.ts'],
    // At most 4 test files at once: with more, the batch dry-run tests (2-3 s each alone)
    // pass the 5 s timeout when the machine is busy
    maxWorkers: 4,
  },
})