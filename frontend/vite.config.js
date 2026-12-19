import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        patient: resolve(__dirname, 'patient/index.html'),
        doctor: resolve(__dirname, 'doctor/index.html'),
        receptionist: resolve(__dirname, 'receptionist/index.html'),
        admin: resolve(__dirname, 'admin/index.html'),
        lab: resolve(__dirname, 'lab/index.html'),
        pharmacy: resolve(__dirname, 'pharmacy/index.html'),
        billing: resolve(__dirname, 'billing/index.html'),
        nursing: resolve(__dirname, 'nursing/index.html'),
      },
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          charts: ['recharts'],
          documents: ['jspdf', 'jspdf-autotable', 'xlsx', 'jszip'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
