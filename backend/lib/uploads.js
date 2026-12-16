const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOAD_DIRECTORY = path.join(__dirname, '..', 'uploads');
const AVATAR_DIRECTORY = path.join(UPLOAD_DIRECTORY, 'avatars');
const CHAT_DIRECTORY = path.join(UPLOAD_DIRECTORY, 'chat');

fs.mkdirSync(AVATAR_DIRECTORY, { recursive: true });
fs.mkdirSync(CHAT_DIRECTORY, { recursive: true });

const allowedTypes = new Map([
    ['.jpg', new Set(['image/jpeg'])],
    ['.jpeg', new Set(['image/jpeg'])],
    ['.png', new Set(['image/png'])],
    ['.gif', new Set(['image/gif'])],
    ['.webp', new Set(['image/webp'])],
    ['.mp4', new Set(['video/mp4'])],
    ['.webm', new Set(['video/webm'])],
    ['.pdf', new Set(['application/pdf'])],
    ['.doc', new Set(['application/msword'])],
    ['.docx', new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])],
    ['.xls', new Set(['application/vnd.ms-excel'])],
    ['.xlsx', new Set(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])],
    ['.ppt', new Set(['application/vnd.ms-powerpoint'])],
    ['.pptx', new Set(['application/vnd.openxmlformats-officedocument.presentationml.presentation'])],
    ['.txt', new Set(['text/plain'])],
    ['.csv', new Set(['text/csv', 'application/vnd.ms-excel', 'text/plain'])],
]);
const avatarExtensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

function createStorage(destination) {
    return multer.diskStorage({
        destination,
        filename(_req, file, callback) {
            const extension = path.extname(file.originalname).toLowerCase();
            callback(null, `${crypto.randomUUID()}${extension}`);
        },
    });
}

function rejectFile(message, callback) {
    const error = new Error(message);
    error.status = 400;
    callback(error);
}

const avatarUpload = multer({
    storage: createStorage(AVATAR_DIRECTORY),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(_req, file, callback) {
        const extension = path.extname(file.originalname).toLowerCase();
        if (!avatarExtensions.has(extension) || !allowedTypes.get(extension)?.has(file.mimetype)) {
            return rejectFile('Choose a JPG, PNG, GIF, or WebP image', callback);
        }
        callback(null, true);
    },
});

const chatUpload = multer({
    storage: createStorage(CHAT_DIRECTORY),
    limits: { fileSize: 10 * 1024 * 1024, files: 5 },
    fileFilter(_req, file, callback) {
        const extension = path.extname(file.originalname).toLowerCase();
        if (!allowedTypes.get(extension)?.has(file.mimetype)) {
            return rejectFile('This file type is not supported', callback);
        }
        callback(null, true);
    },
});

module.exports = {
    AVATAR_DIRECTORY,
    CHAT_DIRECTORY,
    avatarUpload,
    chatUpload,
};
