import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/image2_key.txt'],
    },
    watch: {
      ignored: [
        '**/地图基本底图数据/**',
        '**/*.tif',
        '**/*.adf',
        '**/*.shp*',
        '**/*.sr.lock',
        '**/test-results/**',
        '**/playwright-report/**',
        '**/.playwright-mcp/**',
      ],
    },
  },
})
