import { contextBridge, ipcRenderer } from 'electron'

export interface ElectronAPI {
  startRecording: () => Promise<string | null>
  writeChunk: (chunk: ArrayBuffer) => Promise<void>
  stopRecording: () => Promise<string | null>
  showRecording: (file: string) => Promise<void>
}

const electronAPI: ElectronAPI = {
  startRecording: () => ipcRenderer.invoke('start-recording'),
  writeChunk: (chunk) => ipcRenderer.invoke('write-chunk', chunk),
  stopRecording: () => ipcRenderer.invoke('stop-recording'),
  showRecording: (file) => ipcRenderer.invoke('show-recording', file),
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
