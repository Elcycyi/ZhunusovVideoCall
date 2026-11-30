import { useEffect, useRef, useState } from 'react'
import './App.css'

const WS_URL = 'wss://inai-col3.fishrungames.com/signaling/'

type Status = 'idle' | 'waiting' | 'connecting' | 'connected' | 'error'

const STATUS_TEXT: Record<Status, string> = {
  idle: 'Не подключено',
  waiting: 'Ждём собеседника…',
  connecting: 'Соединение…',
  connected: 'В звонке',
  error: 'Ошибка подключения',
}

function App() {
  const [joined, setJoined] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [hasRemote, setHasRemote] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [recording, setRecording] = useState(false)
  const [recSeconds, setRecSeconds] = useState(0)
  const [savedFile, setSavedFile] = useState<string | null>(null)

  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)

  const localStreamRef = useRef<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)

  // запись звонка
  const recorderRef = useRef<MediaRecorder | null>(null)
  const drawTimerRef = useRef<number | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve())
  const camOnRef = useRef(true)

  useEffect(() => {
    camOnRef.current = camOn
  }, [camOn])

  // таймер записи
  useEffect(() => {
    if (!recording) {
      setRecSeconds(0)
      return
    }
    const id = setInterval(() => setRecSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [recording])

  // таймер звонка
  useEffect(() => {
    if (status !== 'connected') {
      setSeconds(0)
      return
    }
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [status])

  const clearRemote = () => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null
    setHasRemote(false)
  }

  const createPeerConnection = (ws: WebSocket) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    pcRef.current = pc

    localStreamRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, localStreamRef.current!)
    })

    pc.ontrack = (e) => {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = e.streams[0]
      }
      setHasRemote(true)
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate }))
      }
    }

    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return
      if (pc.connectionState === 'connected') setStatus('connected')
      if (pc.connectionState === 'failed') setStatus('error')
    }

    return pc
  }

  const joinCall = async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
    } catch {
      setStatus('error')
      return
    }

    localStreamRef.current = stream
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream
    }
    setMicOn(true)
    setCamOn(true)

    const ws = new WebSocket(WS_URL)
    wsRef.current = ws
    setJoined(true)
    setStatus('waiting')

    ws.onopen = async () => {
      const pc = createPeerConnection(ws)
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      ws.send(JSON.stringify({ type: 'offer', offer }))
    }

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data)

      if (msg.type === 'offer') {
        pcRef.current?.close()
        setStatus('connecting')
        const pc = createPeerConnection(ws)
        await pc.setRemoteDescription(msg.offer)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        ws.send(JSON.stringify({ type: 'answer', answer }))
      }

      if (msg.type === 'answer') {
        setStatus('connecting')
        await pcRef.current?.setRemoteDescription(msg.answer)
      }

      if (msg.type === 'ice') {
        await pcRef.current?.addIceCandidate(msg.candidate)
      }

      if (msg.type === 'peer-left') {
        pcRef.current?.close()
        pcRef.current = null
        clearRemote()
        setStatus('waiting')
      }
    }

    // сервер выкидывает первого, если подключился третий
    ws.onclose = () => {
      if (wsRef.current === ws) leaveCall()
    }
  }

  // рисуем видео в прямоугольник с обрезкой краёв (как object-fit: cover)
  const drawCover = (
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    x: number, y: number, w: number, h: number,
    mirror = false,
  ) => {
    const vw = video.videoWidth
    const vh = video.videoHeight
    const scale = Math.max(w / vw, h / vh)
    const sw = w / scale
    const sh = h / scale
    ctx.save()
    if (mirror) {
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      x = 0
      y = 0
    }
    ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, x, y, w, h)
    ctx.restore()
  }

  const startRecording = async () => {
    const api = window.electronAPI
    setSavedFile(null)

    // в Electron сначала выбираем, куда сохранить файл
    if (api) {
      const file = await api.startRecording()
      if (!file) return
    }

    // видео: собеседник на весь кадр, своя камера в углу
    const W = 1280
    const H = 720
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!
    drawTimerRef.current = window.setInterval(() => {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      const remote = remoteVideoRef.current
      const local = localVideoRef.current
      if (remote && remote.videoWidth) drawCover(ctx, remote, 0, 0, W, H)
      if (local && local.videoWidth && camOnRef.current) {
        ctx.fillStyle = '#262b38'
        ctx.fillRect(W - 336, H - 256, 320, 240)
        drawCover(ctx, local, W - 334, H - 254, 316, 236, true)
      }
    }, 1000 / 30)

    // звук: свой микрофон + собеседник
    const audioCtx = new AudioContext()
    audioCtxRef.current = audioCtx
    const dest = audioCtx.createMediaStreamDestination()
    const sources = [localStreamRef.current, remoteVideoRef.current?.srcObject as MediaStream | null]
    for (const s of sources) {
      if (s && s.getAudioTracks().length > 0) {
        audioCtx.createMediaStreamSource(s).connect(dest)
      }
    }

    const out = new MediaStream([
      ...canvas.captureStream(30).getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ])
    const recorder = new MediaRecorder(out, { mimeType: 'video/webm;codecs=vp8,opus' })
    recorderRef.current = recorder
    chunksRef.current = []
    writeQueueRef.current = Promise.resolve()

    recorder.ondataavailable = (e) => {
      if (e.data.size === 0) return
      if (api) {
        // куски пишем в файл строго по очереди
        writeQueueRef.current = writeQueueRef.current.then(async () =>
          api.writeChunk(await e.data.arrayBuffer()),
        )
      } else {
        chunksRef.current.push(e.data)
      }
    }

    recorder.onstop = async () => {
      if (drawTimerRef.current) clearInterval(drawTimerRef.current)
      drawTimerRef.current = null
      audioCtx.close()
      audioCtxRef.current = null
      out.getTracks().forEach((t) => t.stop())

      if (api) {
        await writeQueueRef.current
        setSavedFile(await api.stopRecording())
      } else {
        // в браузере — просто скачиваем файл
        const blob = new Blob(chunksRef.current, { type: 'video/webm' })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `recording-${Date.now()}.webm`
        a.click()
        setSavedFile(a.download)
      }
    }

    recorder.start(1000) // кусок раз в секунду
    setRecording(true)
  }

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
    recorderRef.current = null
    setRecording(false)
  }

  const leaveCall = () => {
    stopRecording()
    pcRef.current?.close()
    pcRef.current = null
    wsRef.current?.close()
    wsRef.current = null
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null
    }
    clearRemote()
    setJoined(false)
    setStatus('idle')
  }

  const toggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? []
    tracks.forEach((t) => (t.enabled = !micOn))
    setMicOn(!micOn)
  }

  const toggleCam = () => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? []
    tracks.forEach((t) => (t.enabled = !camOn))
    setCamOn(!camOn)
  }

  useEffect(() => {
    return () => leaveCall()
  }, [])

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  const time = fmt(seconds)

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark">Z</span>
          <span>Zhunusov<b>Call</b></span>
        </div>
        {recording && (
          <div className="rec-badge">
            <span className="rec-dot" />
            REC {fmt(recSeconds)}
          </div>
        )}
        <div className={`status status-${status}`}>
          <span className="dot" />
          {STATUS_TEXT[status]}
          {status === 'connected' && <span className="timer">{time}</span>}
        </div>
      </header>

      <main className="stage">
        <video ref={remoteVideoRef} className="remote" autoPlay playsInline />
        {!hasRemote && (
          <div className="placeholder">
            <div className="avatar">?</div>
            <p>{joined ? 'Собеседник ещё не подключился' : 'Нажмите «Начать звонок»'}</p>
          </div>
        )}

        <div className={`self ${joined ? '' : 'hidden'}`}>
          <video ref={localVideoRef} autoPlay playsInline muted />
          {!camOn && <div className="self-off">Камера выключена</div>}
        </div>
      </main>

      <footer className="controls">
        {!joined ? (
          <button className="btn btn-start" onClick={joinCall}>
            Начать звонок
          </button>
        ) : (
          <>
            <button className={`btn round ${micOn ? '' : 'off'}`} onClick={toggleMic} title="Микрофон">
              {micOn ? '🎤' : '🔇'}
            </button>
            <button className={`btn round ${camOn ? '' : 'off'}`} onClick={toggleCam} title="Камера">
              {camOn ? '📷' : '🚫'}
            </button>
            <button
              className={`btn btn-rec ${recording ? 'active' : ''}`}
              onClick={recording ? stopRecording : startRecording}
              title="Запись звонка"
            >
              <span className="rec-icon" />
              {recording ? 'Остановить запись' : 'Запись'}
            </button>
            <button className="btn btn-end" onClick={leaveCall}>
              Завершить
            </button>
          </>
        )}
      </footer>

      {savedFile && (
        <div className="saved">
          Запись сохранена: <b>{savedFile}</b>
          {window.electronAPI && (
            <button onClick={() => window.electronAPI!.showRecording(savedFile)}>Показать в папке</button>
          )}
          <button onClick={() => setSavedFile(null)}>✕</button>
        </div>
      )}
    </div>
  )
}

export default App
