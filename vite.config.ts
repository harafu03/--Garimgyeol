import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwind()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['exceljs', 'papaparse', 're2js', 'saxes', 'fflate'] },
  test: { include: ['tests/**/*.test.ts'], coverage: { include: ['src/core/**/*.ts'] } },
})
