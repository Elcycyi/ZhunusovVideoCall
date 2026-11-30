# Видеособеседование 1 на 1 (WebRTC)

Статический сайт: `index.html`, `style.css`, `app.js`.
Signaling: `wss://inai-col3.fishrungames.com/signaling/`.

## Как работает
1. Нажимаешь «Начать звонок» → камера/микрофон → подключение к websocket → отправка `{type:'join'}`.
2. Тот, кто уже был в комнате, получает `join`, создаёт `offer` и отправляет его.
3. Второй отвечает `answer`. Обе стороны обмениваются `{type:'candidate'}`.
4. Если собеседник ушёл, сервер присылает `{type:'peer-left'}` → соединение сбрасывается и ждём нового.

## Локальный запуск
```
python -m http.server 8080
```
Открыть http://localhost:8080 в двух окнах браузера.

## Деплой на GitHub Pages
1. Создать публичный репозиторий на GitHub (например `webrtc-videocall`).
2. В этой папке:
   ```
   git init
   git add .
   git commit -m "WebRTC video call"
   git branch -M main
   git remote add origin https://github.com/<логин>/webrtc-videocall.git
   git push -u origin main
   ```
3. Settings → Pages → Source: «Deploy from a branch», ветка `main`, папка `/ (root)`.
4. Через минуту сайт будет на `https://<логин>.github.io/webrtc-videocall/`.
