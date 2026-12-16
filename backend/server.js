require('dotenv').config();
const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const { Server } = require('socket.io');
const authRoutes = require('./routes/Auth');
const peopleRoutes = require('./routes/People');
const groupRoutes = require('./routes/Groups');
const messageRoutes = require('./routes/Message');
const attachmentRoutes = require('./routes/Attachments');
const Message = require('./models/Message');
const Attachment = require('./models/Attachment');
const { authenticate, findSession } = require('./lib/auth');
const { conversationParticipants, hasConversationAccess } = require('./lib/chatAccess');
const { AVATAR_DIRECTORY } = require('./lib/uploads');

const app = express();
const server = http.createServer(app);

const CLIENT_ORIGINS = [...new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://commonroom-1.onrender.com',
    ...(process.env.CLIENT_ORIGIN || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
])];

app.use(cors({ origin: CLIENT_ORIGINS }));
app.use(express.json());
app.use('/media/avatars', express.static(AVATAR_DIRECTORY, {
    dotfiles: 'deny',
    index: false,
    maxAge: '1d',
    setHeaders(res) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
    },
}));

app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/people', authenticate, peopleRoutes);
app.use('/api/groups', authenticate, groupRoutes);
app.use('/api/messages', authenticate, messageRoutes);
app.use('/api/attachments', authenticate, attachmentRoutes);

const io = new Server(server, {
    cors: {
        origin: CLIENT_ORIGINS,
        methods: ['GET', 'POST'],
    },
});
app.set('io', io);
const connectedUsers = new Map();
app.set('presence', connectedUsers);

io.use(async (socket, next) => {
    try {
        const session = await findSession(socket.handshake.auth?.token);
        if (!session) return next(new Error('Please sign in to use chat'));

        socket.data.user = session.user;
        next();
    } catch (err) {
        next(err);
    }
});

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);
    const userId = String(socket.data.user._id);
    const userSockets = connectedUsers.get(userId) || new Set();
    const wasOffline = userSockets.size === 0;
    userSockets.add(socket.id);
    connectedUsers.set(userId, userSockets);
    socket.join(`user:${userId}`);
    if (wasOffline) io.emit('presence_changed', { userId, online: true });

    socket.on('join_conversation', async (payload = {}) => {
        try {
            const conversationId = payload?.conversationId;
            if (await hasConversationAccess(userId, conversationId)) {
                socket.join(`conversation:${conversationId}`);
            } else {
                socket.emit('message_error', { error: 'You do not have access to this conversation' });
            }
        } catch (err) {
            console.error('Error joining conversation:', err);
            socket.emit('message_error', { error: 'Could not open this conversation' });
        }
    });

    socket.on('send_message', async (payload = {}, reply) => {
        const acknowledge = (result) => {
            if (typeof reply === 'function') reply(result);
            if (result.error) socket.emit('message_error', result);
        };
        try {
            const { conversationId, text } = payload || {};
            const cleanText = typeof text === 'string' ? text.trim() : '';
            const attachmentIds = Array.isArray(payload?.attachmentIds) ? payload.attachmentIds : [];
            if (cleanText.length > 4000) {
                return acknowledge({ error: 'Messages can contain up to 4000 characters' });
            }
            if (
                attachmentIds.length > 5 ||
                attachmentIds.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id)) ||
                new Set(attachmentIds.map(String)).size !== attachmentIds.length
            ) {
                return acknowledge({ error: 'The attached files are invalid' });
            }
            if (!cleanText && attachmentIds.length === 0) {
                return acknowledge({ error: 'Write a message or attach a file' });
            }
            if (!(await hasConversationAccess(userId, conversationId))) {
                return acknowledge({ error: 'You do not have access to this conversation' });
            }

            const attachments = attachmentIds.length
                ? await Attachment.find({
                    _id: { $in: attachmentIds },
                    conversationId,
                    uploadedBy: socket.data.user._id,
                }).lean()
                : [];
            if (attachments.length !== attachmentIds.length) {
                return acknowledge({ error: 'One or more attached files are unavailable' });
            }

            const savedMessage = await Message.create({
                conversationId,
                senderUser: userId,
                readBy: [userId],
                sender: socket.data.user.username,
                text: cleanText,
                attachments: attachments.map((attachment) => ({
                    attachmentId: attachment._id,
                    originalName: attachment.originalName,
                    mimeType: attachment.mimeType,
                    size: attachment.size,
                })),
            });

            const clientMessage = savedMessage.toObject();
            delete clientMessage.hiddenFor;
            clientMessage.attachments = clientMessage.attachments.map(
                ({ hiddenFor: _hiddenFor, ...attachment }) => attachment
            );

            socket.join(`conversation:${conversationId}`);
            io.to(`conversation:${conversationId}`).emit('receive_message', clientMessage);
            const participants = await conversationParticipants(conversationId);
            for (const recipientId of (participants || []).filter((id) => id !== userId)) {
                io.to(`user:${recipientId}`).emit('incoming_message', {
                    conversationId,
                    message: clientMessage,
                });
            }
            acknowledge({ success: true });
        } catch (err) {
            console.error('Error saving message:', err);
            acknowledge({ error: 'Could not send message' });
        }
    });

    socket.on('ack_message_delivered', async (payload = {}) => {
        try {
            const { conversationId, messageId } = payload;
            if (
                typeof conversationId !== 'string' ||
                !mongoose.isValidObjectId(messageId) ||
                !(await hasConversationAccess(userId, conversationId))
            ) {
                return;
            }

            const message = await Message.findOne({
                _id: messageId,
                conversationId,
                senderUser: { $ne: userId },
            }).select('senderUser deliveredTo readBy');
            if (!message) return;

            await Message.updateOne(
                { _id: messageId, conversationId },
                { $addToSet: { deliveredTo: userId } }
            );
            const updated = await Message.findById(messageId).select('senderUser deliveredTo readBy').lean();
            io.to(`user:${String(updated.senderUser)}`).emit('message_status', {
                messageId: String(messageId),
                deliveredTo: updated.deliveredTo.map(String),
                readBy: updated.readBy.map(String),
            });
        } catch (err) {
            console.error('Error recording message delivery:', err);
        }
    });

    socket.on('call_signal', async (payload = {}, acknowledge) => {
        const reply = (result) => {
            if (typeof acknowledge === 'function') acknowledge(result);
        };
        try {
            const { conversationId, toUserId, callId, type } = payload || {};
            const allowedTypes = ['offer', 'answer', 'ice_candidate', 'reject', 'hangup'];
            if (
                typeof conversationId !== 'string' ||
                !mongoose.isValidObjectId(toUserId) ||
                typeof callId !== 'string' ||
                callId.length > 128 ||
                !allowedTypes.includes(type)
            ) {
                return reply({ error: 'Invalid call signal' });
            }

            const participants = await conversationParticipants(conversationId);
            if (
                !participants ||
                participants.length !== 2 ||
                conversationId.startsWith('group:') ||
                !participants.includes(userId) ||
                !participants.includes(String(toUserId)) ||
                !(await hasConversationAccess(userId, conversationId))
            ) {
                return reply({ error: 'You do not have access to call this person' });
            }
            if (type === 'offer' && !['audio', 'video'].includes(payload.mediaType)) {
                return reply({ error: 'Choose audio or video for this call' });
            }
            if (type === 'offer' && !connectedUsers.has(String(toUserId))) {
                return reply({ error: 'This person is offline' });
            }
            if (
                (type === 'offer' || type === 'answer') &&
                (
                    !payload.sdp ||
                    typeof payload.sdp !== 'object' ||
                    payload.sdp.type !== type ||
                    typeof payload.sdp.sdp !== 'string' ||
                    payload.sdp.sdp.length > 100000
                )
            ) {
                return reply({ error: 'Invalid call description' });
            }
            if (
                type === 'ice_candidate' &&
                (
                    !payload.candidate ||
                    typeof payload.candidate !== 'object' ||
                    typeof payload.candidate.candidate !== 'string' ||
                    payload.candidate.candidate.length > 4096
                )
            ) {
                return reply({ error: 'Invalid network candidate' });
            }

            io.to(`user:${String(toUserId)}`).emit('call_signal', {
                conversationId,
                callId,
                type,
                mediaType: payload.mediaType,
                sdp: payload.sdp,
                candidate: payload.candidate,
                fromUserId: userId,
                fromUsername: socket.data.user.username,
            });
            reply({ success: true });
        } catch (err) {
            console.error('Error relaying call signal:', err);
            reply({ error: 'Could not connect the call' });
        }
    });

    socket.on('disconnect', () => {
        console.log(`Socket disconnected: ${socket.id}`);
        const remainingSockets = connectedUsers.get(userId);
        if (!remainingSockets) return;
        remainingSockets.delete(socket.id);
        if (remainingSockets.size === 0) {
            connectedUsers.delete(userId);
            io.emit('presence_changed', { userId, online: false });
        }
    });
});

app.use((err, _req, res, _next) => {
    console.error('Request error:', err);
    const status = err instanceof multer.MulterError
        ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400)
        : err.status || 500;
    res.status(status).json({
        error: status === 413
            ? 'File is larger than the allowed size limit'
            : status >= 500 ? 'The request could not be completed' : err.message,
    });
});

const PORT = process.env.PORT || 5001;

mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
        console.log('Connected to MongoDB');
        server.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`);
        });
    })
    .catch((err) => {
        console.error('MongoDB connection error:', err);
        process.exit(1);
    });