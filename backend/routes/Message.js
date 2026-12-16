const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Attachment = require('../models/Attachment');
const Friendship = require('../models/Friendship');
const Group = require('../models/Group');
const { CHAT_DIRECTORY } = require('../lib/uploads');
const {
    conversationIdFor,
    conversationParticipants,
    hasConversationAccess,
} = require('../lib/chatAccess');

const router = express.Router();

function presentMessage(message, userId) {
    const data = typeof message.toObject === 'function' ? message.toObject() : message;
    if ((data.hiddenFor || []).some((id) => String(id) === String(userId))) return null;

    const { hiddenFor, ...visible } = data;
    visible.attachments = (data.attachments || [])
        .filter((attachment) =>
            !(attachment.hiddenFor || []).some((id) => String(id) === String(userId))
        )
        .map(({ hiddenFor: _hiddenFor, ...attachment }) => attachment);

    if (!visible.deletedForEveryone && !visible.text && visible.attachments.length === 0) {
        return null;
    }

    return visible;
}

async function removeStoredFiles(attachments) {
    const results = await Promise.allSettled(
        attachments.map((attachment) =>
            fs.promises.unlink(path.join(CHAT_DIRECTORY, attachment.storedName))
        )
    );

    for (const result of results) {
        if (result.status === 'rejected' && result.reason.code !== 'ENOENT') {
            console.error('Failed to remove a chat attachment:', result.reason);
        }
    }
}

async function emitConversationChanged(req, conversationId) {
    req.app.get('io')?.to(`conversation:${conversationId}`).emit('conversation_changed', {
        conversationId,
    });
    for (const participantId of (await conversationParticipants(conversationId)) || []) {
        req.app.get('io')?.to(`user:${participantId}`).emit('unread_counts_updated');
    }
}

async function findAuthorizedMessage(req, res, next) {
    const { conversationId, messageId } = req.params;
    if (!(await hasConversationAccess(req.user._id, conversationId))) {
        res.status(403).json({ error: 'You do not have access to this conversation' });
        return null;
    }
    if (!mongoose.isValidObjectId(messageId)) {
        res.status(404).json({ error: 'Message not found' });
        return null;
    }

    const message = await Message.findOne({ _id: messageId, conversationId });
    if (!message) {
        res.status(404).json({ error: 'Message not found' });
        return null;
    }
    return message;
}

router.get('/unread', async (req, res, next) => {
    try {
        const userId = req.user._id;
        const friendships = await Friendship.find({
            status: 'accepted',
            $or: [{ userA: userId }, { userB: userId }],
        }).select('userA userB');
        const conversationIds = friendships.map((friendship) =>
            conversationIdFor(friendship.userA, friendship.userB)
        );
        const groups = await Group.find({ members: userId }).select('conversationId').lean();
        conversationIds.push(...groups.map((group) => group.conversationId));

        if (conversationIds.length === 0) return res.json([]);

        const unread = await Message.aggregate([
            {
                $match: {
                    conversationId: { $in: conversationIds },
                    senderUser: { $ne: userId },
                    readBy: { $ne: userId },
                    hiddenFor: { $ne: userId },
                    deletedForEveryone: { $ne: true },
                },
            },
            { $group: { _id: '$conversationId', count: { $sum: 1 } } },
        ]);

        res.json(unread.map(({ _id, count }) => ({ conversationId: _id, count })));
    } catch (err) {
        next(err);
    }
});

router.post('/:conversationId/read', async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        if (!(await hasConversationAccess(req.user._id, conversationId))) {
            return res.status(403).json({ error: 'You do not have access to this conversation' });
        }

        const unreadMessages = await Message.find({
            conversationId,
            senderUser: { $ne: req.user._id },
            readBy: { $ne: req.user._id },
            hiddenFor: { $ne: req.user._id },
            deletedForEveryone: { $ne: true },
        }).select('_id senderUser deliveredTo readBy').lean();
        await Message.updateMany(
            {
                conversationId,
                senderUser: { $ne: req.user._id },
                readBy: { $ne: req.user._id },
                hiddenFor: { $ne: req.user._id },
                deletedForEveryone: { $ne: true },
            },
            { $addToSet: { readBy: req.user._id } }
        );
        const io = req.app.get('io');
        for (const message of unreadMessages) {
            io?.to(`user:${String(message.senderUser)}`).emit('message_status', {
                messageId: String(message._id),
                deliveredTo: (message.deliveredTo || []).map(String),
                readBy: [...(message.readBy || []).map(String), String(req.user._id)],
            });
        }
        io?.to(`user:${String(req.user._id)}`).emit('unread_counts_updated');
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.get('/:conversationId/shared', async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        if (!(await hasConversationAccess(req.user._id, conversationId))) {
            return res.status(403).json({ error: 'You do not have access to this conversation' });
        }

        const parsedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isFinite(parsedLimit)
            ? Math.min(Math.max(parsedLimit, 1), 100)
            : 50;
        const parsedOffset = Number.parseInt(req.query.offset, 10);
        const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;
        const messages = await Message.find({
            conversationId,
            hiddenFor: { $ne: req.user._id },
        })
            .select('text attachments createdAt deletedForEveryone hiddenFor')
            .sort({ createdAt: -1, _id: -1 })
            .skip(offset)
            .limit(limit + 1)
            .lean();

        const hasMore = messages.length > limit;
        const items = messages
            .slice(0, limit)
            .map((message) => presentMessage(message, req.user._id))
            .filter(Boolean)
            .map(({ _id, text, attachments, createdAt }) => ({
                messageId: _id,
                text,
                attachments,
                createdAt,
            }));
        res.json({ items, hasMore, nextOffset: offset + limit });
    } catch (err) {
        next(err);
    }
});

router.get('/:conversationId', async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        if (!(await hasConversationAccess(req.user._id, conversationId))) {
            return res.status(403).json({ error: 'You do not have access to this conversation' });
        }

        const parsedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isFinite(parsedLimit)
            ? Math.min(Math.max(parsedLimit, 1), 200)
            : 50;

        const messages = await Message.find({ conversationId })
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();

        res.json(
            messages
                .reverse()
                .map((message) => presentMessage(message, req.user._id))
                .filter(Boolean)
        );
    } catch (err) {
        next(err);
    }
});

router.delete('/:conversationId/:messageId/attachments/:attachmentId', async (req, res, next) => {
    try {
        const { conversationId, attachmentId } = req.params;
        const message = await findAuthorizedMessage(req, res, next);
        if (!message) return;
        if (!mongoose.isValidObjectId(attachmentId)) {
            return res.status(404).json({ error: 'Attachment not found' });
        }

        const ownsMessage = String(message.senderUser) === String(req.user._id);
        const scope = req.body?.scope;
        if (scope !== 'me' && scope !== 'everyone') {
            return res.status(400).json({ error: 'Choose whether to delete this file for you or everyone' });
        }
        if (scope === 'everyone' && !ownsMessage) {
            return res.status(403).json({ error: 'You can only delete your own files for everyone' });
        }

        const attachmentIndex = message.attachments.findIndex(
            (item) => String(item.attachmentId) === attachmentId
        );
        if (attachmentIndex === -1) return res.status(404).json({ error: 'Attachment not found' });

        const attachment = await Attachment.findById(attachmentId).lean();
        if (scope === 'me') {
            message.attachments[attachmentIndex].hiddenFor.addToSet(req.user._id);
            message.readBy.addToSet(req.user._id);
            await message.save();

            req.app.get('io')?.to(`user:${req.user._id}`).emit('attachment_hidden', {
                conversationId,
                messageId: String(message._id),
                attachmentId,
            });
            req.app.get('io')?.to(`user:${req.user._id}`).emit('unread_counts_updated');
            const visible = presentMessage(message, req.user._id);
            return res.json({
                success: true,
                messageHidden: !visible,
                message: visible,
            });
        }

        message.attachments.splice(attachmentIndex, 1);
        if (!message.text && message.attachments.length === 0) {
            message.deletedForEveryone = true;
            message.text = 'This message was deleted';
        }
        await message.save();
        await Attachment.deleteOne({ _id: attachmentId });
        if (attachment) await removeStoredFiles([attachment]);

        await emitConversationChanged(req, conversationId);
        res.json({ success: true, message: presentMessage(message, req.user._id) });
    } catch (err) {
        next(err);
    }
});

router.delete('/:conversationId/:messageId', async (req, res, next) => {
    try {
        const { conversationId } = req.params;
        const message = await findAuthorizedMessage(req, res, next);
        if (!message) return;

        const scope = req.body?.scope;
        if (scope !== 'me' && scope !== 'everyone') {
            return res.status(400).json({ error: 'Choose whether to delete this message for you or everyone' });
        }

        if (scope === 'me') {
            message.hiddenFor.addToSet(req.user._id);
            message.readBy.addToSet(req.user._id);
            await message.save();
            req.app.get('io')?.to(`user:${req.user._id}`).emit('message_hidden', {
                conversationId,
                messageId: String(message._id),
            });
            req.app.get('io')?.to(`user:${req.user._id}`).emit('unread_counts_updated');
            return res.json({ success: true, messageHidden: true });
        }

        if (String(message.senderUser) !== String(req.user._id)) {
            return res.status(403).json({ error: 'You can only delete your own messages for everyone' });
        }
        if (message.deletedForEveryone) {
            return res.status(409).json({ error: 'This message was already deleted for everyone' });
        }

        const attachmentIds = message.attachments.map((attachment) => attachment.attachmentId);
        const attachments = attachmentIds.length
            ? await Attachment.find({ _id: { $in: attachmentIds } }).lean()
            : [];
        message.text = 'This message was deleted';
        message.attachments = [];
        message.deletedForEveryone = true;
        await message.save();
        if (attachmentIds.length) {
            await Attachment.deleteMany({ _id: { $in: attachmentIds } });
        }
        await removeStoredFiles(attachments);

        await emitConversationChanged(req, conversationId);
        res.json({ success: true, message: presentMessage(message, req.user._id) });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
