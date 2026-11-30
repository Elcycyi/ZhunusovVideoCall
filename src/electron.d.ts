// API, которое preload.cts пробрасывает в окно (в обычном браузере его нет)
interface Window {
  electronAPI?: {
    startRecording: () => Promise<string | null>
    writeChunk: (chunk: ArrayBuffer) => Promise<void>
    stopRecording: () => Promise<string | null>
    showRecording: (file: string) => Promise<void>
  }
}
