import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages 에서는 https://<아이디>.github.io/pullwise-raid-lab/ 아래에서 열린다.
// 배포 워크플로가 BASE_PATH 를 넘긴다 (로컬 개발은 '/').
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  server: {
    // GitHub Codespaces 의 포트 포워딩 주소(*.app.github.dev)로 접속할 수 있게 허용
    allowedHosts: ['.app.github.dev'],
  },
})
