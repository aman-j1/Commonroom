const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
    {
        conversationId: {
            type: String,
            required: true,
        },
        senderUser: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        readBy: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],
        deliveredTo: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],
        hiddenFor: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],
        deletedForEveryone: {
            type: Boolean,
            default: false,
        },
        sender: {
            type: String,
            required: true,
            trim: true,
        },
        text: {
            type: String,
            trim: true,
            maxlength: 4000,
            default: '',
        },
        attachments: [
            {
                attachmentId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'Attachment',
                    required: true,
                },
                originalName: {
                    type: String,
                    required: true,
                },
                mimeType: {
                    type: String,
                    required: true,
                },
                size: {
                    type: Number,
                    required: true,
                },
                hiddenFor: [
                    {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: 'User',
                    },
                ],
            },
        ],
    },
    {
        timestamps: true,
    }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);