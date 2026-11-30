import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import fs from 'fs'
import path from 'path'

let mainWindow: BrowserWindow | null = null
let writeStream: fs.WriteStream | null = null
let currentFile: string | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 800,
    title: 'ZhunusovCall',
    backgroundColor: '#0f1117',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../dist/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  })

  if (app.isPackaged) {
    // собранное приложение: берём файлы из dist (vite build)
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  } else {
    // npm run electron:dev — грузим dev-сервер vite
    mainWindow.loadURL('http://localhost:5173')
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ---------- Запись звонка ----------

// Спрашиваем, куда сохранить файл, и открываем поток записи.
ipcMain.handle('start-recording', async () => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: 'Сохранить запись звонка',
    defaultPath: path.join(app.getPath('videos'), `recording-${timestamp}.webm`),
    filters: [{ name: 'WebM video', extensions: ['webm'] }],
  })
  if (result.canceled || !result.filePath) return null

  currentFile = result.filePath
  writeStream = fs.createWriteStream(currentFile)
  await new Promise<void>((resolve, reject) => {
    writeStream!.once('open', () => resolve())
    writeStream!.once('error', (err) => reject(err))
  })
  return currentFile
})

// Кусок записи (MediaRecorder отдаёт их раз в секунду) — дописываем в файл.
ipcMain.handle('write-chunk', async (_event, chunk: ArrayBuffer) => {
  if (!writeStream) return
  const buffer = Buffer.from(chunk)
  const canContinue: boolean = writeStream.write(buffer)
  if (!canContinue) {
    await new Promise<void>((resolve, reject) => {
      writeStream?.once('drain', () => resolve())
      writeStream?.once('error', (err) => reject(err))
    })
  }
})

// Закрываем файл и возвращаем путь к нему.
ipcMain.handle('stop-recording', async () => {
  if (!writeStream) return null
  const stream = writeStream
  writeStream = null
  await new Promise<void>((resolve) => stream.end(() => resolve()))
  const file = currentFile
  currentFile = null
  return file
})

ipcMain.handle('show-recording', (_event, file: string) => {
  shell.showItemInFolder(file)
})

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
