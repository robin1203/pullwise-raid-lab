import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 개발 중에는 /api 요청을 FastAPI(8000번 포트)로 넘긴다.
export default defineConfig({
  plugins: [react()],
  server: {
    // GitHub Codespaces 의 포트 포워딩 주소(*.app.github.dev)로 접속할 수 있게 허용
    allowedHosts: ['.app.github.dev'],
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
