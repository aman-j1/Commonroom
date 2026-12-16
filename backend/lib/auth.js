const crypto = require('crypto');
const AuthSession = require('../models/AuthSession');

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

async function findSession(token) {
    if (typeof token !== 'string' || !token) return null;

    const session = await AuthSession.findOne({
        tokenHash: hashToken(token),
        expiresAt: { $gt: new Date() },
    }).populate('user', 'email username about bio avatarUrl createdAt');

    return session;
}

async function createSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    await AuthSession.create({
        user: userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });

    return token;
}

function authenticate(req, res, next) {
    const authorization = req.get('authorization') || '';
    const [scheme, token] = authorization.split(' ');

    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'Please sign in to continue' });
    }

    findSession(token)
        .then((session) => {
            if (!session) {
                return res.status(401).json({ error: 'Your session has expired' });
            }

            req.authSession = session;
            req.user = session.user;
            next();
        })
        .catch(next);
}

module.exports = { authenticate, createSession, findSession };
