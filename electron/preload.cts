import { contextBridge } from 'electron'

// Для звонка доступ к Node не нужен — WebRTC и WebSocket работают в окне как в браузере.
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
})
