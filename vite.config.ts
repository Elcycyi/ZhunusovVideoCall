import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // чтобы работало на GitHub Pages по адресу /webrtc-videocall/
})
