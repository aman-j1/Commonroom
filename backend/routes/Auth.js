const express = require('express');
const bcrypt = require('bcrypt');
const path = require('path');
const User = require('../models/User');
const AuthSession = require('../models/AuthSession');
const { authenticate, createSession } = require('../lib/auth');
const { avatarUpload } = require('../lib/uploads');

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUserFields = 'email username about bio avatarUrl createdAt';

router.post('/register', async (req, res, next) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';
        const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';

        if (!emailPattern.test(email)) {
            return res.status(400).json({ error: 'Enter a valid email address' });
        }
        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }
        if (username.length < 2 || username.length > 32) {
            return res.status(400).json({ error: 'Username must be 2 to 32 characters' });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.create({ email, passwordHash, username });
        const token = await createSession(user._id);

        res.status(201).json({
            token,
            user: await User.findById(user._id).select(publicUserFields).lean(),
        });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ error: 'An account with this email already exists' });
        }
        next(err);
    }
});

router.post('/login', async (req, res, next) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';
        const user = await User.findOne({ email });

        if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
            return res.status(401).json({ error: 'Email or password is incorrect' });
        }

        res.json({
            token: await createSession(user._id),
            user: await User.findById(user._id).select(publicUserFields).lean(),
        });
    } catch (err) {
        next(err);
    }
});

router.get('/me', authenticate, (req, res) => {
    res.json({ user: req.user });
});

router.post('/avatar', authenticate, avatarUpload.single('avatar'), async (req, res, next) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a profile photo first' });

    try {
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { avatarUrl: `/media/avatars/${path.basename(req.file.filename)}` },
            { new: true }
        ).select(publicUserFields);

        res.status(201).json({ user });
    } catch (err) {
        next(err);
    }
});

router.patch('/profile', authenticate, async (req, res, next) => {
    try {
        const updates = {};
        const fields = {
            username: { max: 32, min: 2 },
            about: { max: 160, min: 0 },
            bio: { max: 500, min: 0 },
        };

        for (const [field, limits] of Object.entries(fields)) {
            if (req.body[field] === undefined) continue;
            if (typeof req.body[field] !== 'string') {
                return res.status(400).json({ error: `${field} must be text` });
            }

            const value = req.body[field].trim();
            if (value.length < limits.min || value.length > limits.max) {
                return res.status(400).json({ error: `${field} has an invalid length` });
            }
            updates[field] = value;
        }

        const user = await User.findByIdAndUpdate(req.user._id, updates, {
            new: true,
            runValidators: true,
        }).select(publicUserFields);

        res.json({ user });
    } catch (err) {
        next(err);
    }
});

router.post('/logout', authenticate, async (req, res, next) => {
    try {
        await AuthSession.findByIdAndDelete(req.authSession._id);
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
