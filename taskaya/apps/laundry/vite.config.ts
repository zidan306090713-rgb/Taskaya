import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // 5174 عشان مايتخانقش مع لوحة الأدمن (5173) — وبيفتح من رابط الـ Codespace
  server: { port: 5174, allowedHosts: ['.app.github.dev'] },
});
