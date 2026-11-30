import { useEffect, useRef, useState } from 'react'

const WS_URL = 'wss://inai-col3.fishrungames.com/signaling/'

function App() {
  const [joined, setJoined] = useState(false)

  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)

  const localStreamRef = useRef<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)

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
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate }))
      }
    }

    return pc
  }

  const joinCall = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    })

    localStreamRef.current = stream
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream
    }

    const ws = new WebSocket(WS_URL)
    wsRef.current = ws
    setJoined(true)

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
        const pc = createPeerConnection(ws)
        await pc.setRemoteDescription(msg.offer)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        ws.send(JSON.stringify({ type: 'answer', answer }))
      }

      if (msg.type === 'answer') {
        const pc = pcRef.current
        await pc?.setRemoteDescription(msg.answer)
      }

      if (msg.type === 'ice') {
        const pc = pcRef.current
        await pc?.addIceCandidate(msg.candidate)
      }

      if (msg.type === 'peer-left') {
        pcRef.current?.close()
        pcRef.current = null
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = null
        }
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
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null
    }
    setJoined(false)
  }

  useEffect(() => {
    return () => leaveCall()
  }, [])

  return (
    <div>
      <button disabled={joined} onClick={joinCall}>Join Call</button>
      <button disabled={!joined} onClick={leaveCall}>Disconnect</button>
      <div>
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          style={{ width: '100%', background: 'black' }}
        />
      </div>
      <div>
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          style={{ width: '100%', background: 'black' }}
        />
      </div>
    </div>
  )
}

export default App
