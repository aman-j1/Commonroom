# Commonroom

A small, private community chat app built with React, Express, Socket.IO, and MongoDB.

## Run locally

1. Configure `backend/.env` with a MongoDB connection string:

   ```env
   MONGO_URI=mongodb://127.0.0.1:27017/commonroom
   PORT=5001
   CLIENT_ORIGIN=http://localhost:5173
   ```

2. Start the API and Socket.IO server:

   ```sh
   cd backend
   npm install
   npm run dev
   ```

3. In another terminal, start the Vite client:

   ```sh
   cd chat-app/client
   npm install
   npm run dev
   ```

The client uses `http://localhost:5001` by default. To use another backend address, set
`VITE_SERVER_URL` in the client environment.

## Deployment

Set `VITE_SERVER_URL` on the static site to the backend's public URL, then trigger a new
static-site deployment so Vite bakes the value into the client bundle. The backend accepts
the Commonroom Render static-site origin and local development origins. Additional permitted
frontend origins can be supplied as a comma-separated `CLIENT_ORIGIN` value on the backend.

## Features

- Email and password registration and sign-in; passwords are hashed with bcrypt.
- Member directory and chat requests. A private conversation is available only after
  the recipient accepts the request.
- Block and unblock controls for direct contacts; blocking removes direct chat access and
  prevents new calls and chat requests.
- Real-time chat-request notifications, so an online recipient sees new requests
  without reloading.
- Persistent unread message counts that clear when a conversation is opened.
- A chat-first layout with searchable direct and group conversations, plus unread/group filters.
- Groups can be created with accepted friends; only current members can read, send, or attach files.
- Live online/offline indicators reflect authenticated Socket.IO connections. An offline user is
  shown with a red status dot.
- Message ticks show sent (one gray tick), delivered to recipients (two gray ticks), and read
  (two Commonroom-green ticks). In groups, delivery/read ticks change when every other member
  has received/read the message.
- Editable username, short About text, Bio, and profile photo upload.
- Authenticated real-time messages saved in MongoDB, including private file attachments.
- Conversation details organize sent media, web links, and documents into separate tabs;
  the composer supports photo/video uploads, documents, and emoji.
- One-to-one voice and video calls using WebRTC, with Socket.IO signaling and call controls.
- Delete messages or individual files for yourself, or delete your own content for
  everyone; global deletion leaves a “This message was deleted” marker and syncs live.

Messages support JPG, PNG, GIF, WebP, MP4, WebM, PDF, Word, Excel, PowerPoint, TXT, and CSV
files, up to 10 MB per file and 5 files per message. Profile photos support JPG, PNG, GIF, or
WebP up to 5 MB. Uploaded files are saved in `backend/uploads`, so this directory must
be persistent when the server is deployed.

Email addresses are used for sign-in and are not shown in the member directory. Email
ownership verification and password reset are not configured in this local-development
version.

Presence is based on whether at least one authenticated client is connected to the Socket.IO
server. It indicates app connectivity, not the strength or reliability of a person's internet
connection. Presence is kept in server memory and resets when the backend restarts.

## Voice and video calls

Calls are available in direct conversations with an online friend. Both users must have the app
open and be signed in. The browser asks for microphone access for voice calls and microphone plus
camera access for video calls. Calls require HTTPS in deployment (localhost is allowed during
development). Group calls are not supported.

The client uses a public STUN server by default. STUN is sufficient for some networks, but calls
may fail behind restrictive NATs or firewalls. For reliable production calls, provide a TURN
service and set these variables in the client environment:

```env
VITE_TURN_URL=turn:turn.example.com:3478,turns:turn.example.com:5349
VITE_TURN_USERNAME=temporary-username
VITE_TURN_CREDENTIAL=temporary-credential
```

`VITE_` variables are included in browser code. Do not use permanent TURN credentials here in
production; issue short-lived TURN credentials from a protected backend endpoint instead.
