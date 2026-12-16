const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema(
    {
        conversationId: {
            type: String,
            required: true,
        },
        uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        storedName: {
            type: String,
            required: true,
        },
        originalName: {
            type: String,
            required: true,
            maxlength: 200,
        },
        mimeType: {
            type: String,
            required: true,
        },
        size: {
            type: Number,
            required: true,
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('Attachment', attachmentSchema);
