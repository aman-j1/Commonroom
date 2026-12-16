const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        passwordHash: {
            type: String,
            required: true,
        },
        username: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 32,
        },
        about: {
            type: String,
            trim: true,
            maxlength: 160,
            default: '',
        },
        bio: {
            type: String,
            trim: true,
            maxlength: 500,
            default: '',
        },
        avatarUrl: {
            type: String,
            trim: true,
            maxlength: 2048,
            default: '',
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
