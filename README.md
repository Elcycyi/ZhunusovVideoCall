# ZhunusovCall

Desktop-приложение для видеозвонков один на один на WebRTC, упакованное в Electron.
Установщик для Windows собран с помощью NSIS.

**Автор:** Aazam Zhunusov

## Скачать

Установщик — в разделе [Releases](../../releases): файл `ZhunusovVideoCall Setup 1.1.0.exe`.

## Возможности

- видеозвонок 1 на 1 через WebRTC
- статус соединения и таймер звонка
- включение и выключение микрофона и камеры
- запись звонка в файл .webm (видео собеседника, своя камера и звук обеих сторон)
- если собеседник вышел, приложение ждёт нового

## Технологии

- React + Vite + TypeScript — интерфейс
- WebRTC (`RTCPeerConnection`, STUN) — передача видео и звука
- WebSocket — signaling-сервер `wss://inai-col3.fishrungames.com/signaling/`
- Electron — desktop-приложение
- electron-builder + NSIS — установщик

## Запуск из исходников

```
npm install
npm run electron:dev     # режим разработки
npm run electron:build   # собрать установщик в папку release/
```
