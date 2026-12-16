const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Attachment = require('../models/Attachment');
const { CHAT_DIRECTORY, chatUpload } = require('../lib/uploads');
const { hasConversationAccess } = require('../lib/chatAccess');

const router = express.Router();

async function requireConversationAccess(req, res, next) {
    try {
        if (!(await hasConversationAccess(req.user._id, req.params.conversationId))) {
            return res.status(403).json({ error: 'You do not have access to this conversation' });
        }
        next();
    } catch (err) {
        next(err);
    }
}

router.post('/:conversationId', requireConversationAccess, chatUpload.array('files', 5), async (req, res, next) => {
    if (!req.files?.length) {
        return res.status(400).json({ error: 'Choose at least one file to attach' });
    }

    try {
        const attachments = await Attachment.insertMany(
            req.files.map((file) => ({
                conversationId: req.params.conversationId,
                uploadedBy: req.user._id,
                storedName: file.filename,
                originalName: path.basename(file.originalname.replace(/\\/g, '/'))
                    .replace(/[\r\n]/g, '')
                    .slice(0, 200),
                mimeType: file.mimetype,
                size: file.size,
            }))
        );

        res.status(201).json({
            attachments: attachments.map((attachment) => ({
                attachmentId: attachment._id,
                originalName: attachment.originalName,
                mimeType: attachment.mimeType,
                size: attachment.size,
            })),
        });
    } catch (err) {
        const cleanupResults = await Promise.allSettled(
            req.files.map((file) => fs.promises.unlink(file.path))
        );
        for (const result of cleanupResults) {
            if (result.status === 'rejected') {
                console.error('Failed to remove an unregistered upload:', result.reason);
            }
        }
        next(err);
    }
});

router.get('/:attachmentId', async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.attachmentId)) {
            return res.status(404).json({ error: 'File not found' });
        }

        const attachment = await Attachment.findById(req.params.attachmentId).lean();
        if (!attachment) return res.status(404).json({ error: 'File not found' });
        if (!(await hasConversationAccess(req.user._id, attachment.conversationId))) {
            return res.status(403).json({ error: 'You cannot access this file' });
        }

        const filePath = path.join(CHAT_DIRECTORY, attachment.storedName);
        res.download(filePath, attachment.originalName, (err) => {
            if (err && !res.headersSent) next(err);
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
