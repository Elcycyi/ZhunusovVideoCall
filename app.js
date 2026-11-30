// Видеозвонок 1 на 1 через WebRTC.
// Signaling: websocket-сервер просто пересылает всё одному другому клиенту,
// а при отключении собеседника присылает { type: 'peer-left' }.

const SIGNALING_URL = 'wss://inai-col3.fishrungames.com/signaling/';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const remotePlaceholder = document.getElementById('remotePlaceholder');
const statusEl = document.getElementById('status');
const logEl = document.getElementById('log');
const startBtn = document.getElementById('startBtn');
const micBtn = document.getElementById('micBtn');
const camBtn = document.getElementById('camBtn');
const hangupBtn = document.getElementById('hangupBtn');

let ws = null;
let pc = null;
let localStream = null;
let pendingCandidates = []; // кандидаты, пришедшие до remoteDescription
let hangingUp = false;

function log(...args) {
  const line = `[${new Date().toLocaleTimeString()}] ${args.join(' ')}`;
  console.log(line);
  logEl.textContent += line + '\n';
  logEl.scrollTop = logEl.scrollHeight;
}

function setStatus(text, cls = '') {
  statusEl.textContent = text;
  statusEl.className = 'status ' + cls;
}

function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

// ---------- RTCPeerConnection ----------

function createPeerConnection() {
  closePeerConnection();
  pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  pc.onicecandidate = (e) => {
    if (e.candidate) send({ type: 'candidate', candidate: e.candidate });
  };

  pc.ontrack = (e) => {
    log('Получен удалённый трек:', e.track.kind);
    remoteVideo.srcObject = e.streams[0];
    remotePlaceholder.classList.add('hidden');
  };

  pc.onconnectionstatechange = () => {
    log('Состояние соединения:', pc.connectionState);
    if (pc.connectionState === 'connected') setStatus('В звонке', 'ok');
    if (pc.connectionState === 'failed') setStatus('Соединение не удалось', 'err');
  };

  return pc;
}

function closePeerConnection() {
  if (pc) {
    pc.ontrack = pc.onicecandidate = pc.onconnectionstatechange = null;
    pc.close();
    pc = null;
  }
  pendingCandidates = [];
  remoteVideo.srcObject = null;
  remotePlaceholder.classList.remove('hidden');
}

async function flushCandidates() {
  for (const c of pendingCandidates) {
    try { await pc.addIceCandidate(c); } catch (err) { log('Ошибка ICE:', err.message); }
  }
  pendingCandidates = [];
}

// ---------- Обработка сообщений signaling ----------

async function handleMessage(msg) {
  switch (msg.type) {
    case 'join':
      // Собеседник только что подключился — мы инициатор звонка.
      log('Собеседник подключился, отправляем offer');
      createPeerConnection();
      await pc.setLocalDescription(await pc.createOffer());
      send({ type: 'offer', sdp: pc.localDescription });
      setStatus('Соединение…', 'wait');
      break;

    case 'offer':
      log('Получен offer, отправляем answer');
      createPeerConnection();
      await pc.setRemoteDescription(msg.sdp);
      await flushCandidates();
      await pc.setLocalDescription(await pc.createAnswer());
      send({ type: 'answer', sdp: pc.localDescription });
      setStatus('Соединение…', 'wait');
      break;

    case 'answer':
      log('Получен answer');
      if (pc && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(msg.sdp);
        await flushCandidates();
      }
      break;

    case 'candidate':
      if (!msg.candidate) break;
      if (pc && pc.remoteDescription) {
        try { await pc.addIceCandidate(msg.candidate); } catch (err) { log('Ошибка ICE:', err.message); }
      } else {
        pendingCandidates.push(msg.candidate);
      }
      break;

    case 'peer-left':
      log('Собеседник отключился');
      closePeerConnection();
      setStatus('Собеседник вышел. Ожидание…', 'wait');
      break;

    default:
      log('Неизвестное сообщение:', JSON.stringify(msg));
  }
}

// ---------- Кнопки ----------

async function start() {
  startBtn.disabled = true;
  hangingUp = false;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  } catch (err) {
    log('Нет доступа к камере/микрофону:', err.message);
    setStatus('Нет доступа к камере', 'err');
    startBtn.disabled = false;
    return;
  }
  localVideo.srcObject = localStream;

  setStatus('Подключение к серверу…', 'wait');
  ws = new WebSocket(SIGNALING_URL);

  ws.onopen = () => {
    log('Подключено к signaling-серверу');
    setStatus('Ожидание собеседника…', 'wait');
    // Сообщаем второму участнику (если он уже здесь), что мы пришли.
    send({ type: 'join' });
  };

  ws.onmessage = async (e) => {
    let msg;
    try { msg = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()); }
    catch { log('Не JSON:', e.data); return; }
    try { await handleMessage(msg); }
    catch (err) { log('Ошибка обработки', msg.type + ':', err.message); }
  };

  ws.onclose = () => {
    log('Соединение с signaling-сервером закрыто');
    if (!hangingUp) {
      // Сервер выкидывает первого, если подключился третий.
      setStatus('Отключено сервером (подключился кто-то третий?)', 'err');
      hangup();
    }
  };

  ws.onerror = () => log('Ошибка websocket');

  micBtn.disabled = camBtn.disabled = hangupBtn.disabled = false;
}

function hangup() {
  hangingUp = true;
  closePeerConnection();
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  localVideo.srcObject = null;

  micBtn.disabled = camBtn.disabled = hangupBtn.disabled = true;
  micBtn.classList.remove('off'); camBtn.classList.remove('off');
  micBtn.textContent = 'Выключить микрофон';
  camBtn.textContent = 'Выключить камеру';
  startBtn.disabled = false;
  if (!statusEl.classList.contains('err')) setStatus('Звонок завершён');
}

function toggleTrack(kind, btn, onText, offText) {
  if (!localStream) return;
  const tracks = kind === 'audio' ? localStream.getAudioTracks() : localStream.getVideoTracks();
  const enabled = !tracks[0]?.enabled;
  tracks.forEach(t => (t.enabled = enabled));
  btn.textContent = enabled ? onText : offText;
  btn.classList.toggle('off', !enabled);
}

startBtn.onclick = start;
hangupBtn.onclick = hangup;
micBtn.onclick = () => toggleTrack('audio', micBtn, 'Выключить микрофон', 'Включить микрофон');
camBtn.onclick = () => toggleTrack('video', camBtn, 'Выключить камеру', 'Включить камеру');
window.addEventListener('beforeunload', () => { hangingUp = true; if (ws) ws.close(); });
