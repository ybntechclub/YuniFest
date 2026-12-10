import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const SUPABASE_PROXY_TARGET =
  process.env.YUNIFEST_SUPABASE_URL || 'https://qopryjdzqylsjgymilyq.supabase.co';

// https://vitejs.dev/config/
export default defineConfig({
  envPrefix: ['YUNIFEST_', 'VITE_'],
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: false,
    proxy: {
      '/supabase-api': {
        target: SUPABASE_PROXY_TARGET,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/supabase-api/, ''),
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: false,
    proxy: {
      '/supabase-api': {
        target: SUPABASE_PROXY_TARGET,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/supabase-api/, ''),
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          ui: ['lucide-react', 'clsx', 'tailwind-merge'],
          motion: ['framer-motion', 'lenis'],
        },
      },
    },
  },
})
