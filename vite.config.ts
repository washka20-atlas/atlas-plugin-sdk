import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  ...(mode === 'panel' ? {
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      emptyOutDir: false,
      lib: {
        entry: 'example/panel.ts',
        name: 'AtlasPanel',
        formats: ['iife'],
        fileName: () => 'panel.js',
        cssFileName: 'plugin',
      },
    },
  } : {
    build: {
      lib: { entry: 'example/plugin.ts', formats: ['es'], fileName: 'plugin' },
      rolldownOptions: { external: ['vue'] },
    },
  }),
}))
