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

  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)

  const localStreamRef = useRef<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)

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

  const leaveCall = () => {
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

  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark">Z</span>
          <span>Zhunusov<b>Call</b></span>
        </div>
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
            <button className="btn btn-end" onClick={leaveCall}>
              Завершить
            </button>
          </>
        )}
      </footer>
    </div>
  )
}

export default App
