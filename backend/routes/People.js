const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Friendship = require('../models/Friendship');
const { conversationIdFor } = require('../lib/chatAccess');

const router = express.Router();
const publicUserFields = 'username about bio avatarUrl createdAt';

function addPresence(req, person) {
    return {
        ...person,
        isOnline: Boolean(req.app.get('presence')?.has(String(person._id))),
    };
}

function orderedPair(firstUserId, secondUserId) {
    return [String(firstUserId), String(secondUserId)].sort();
}

router.get('/', async (req, res, next) => {
    try {
        const userId = String(req.user._id);
        const blockedRelations = await Friendship.find({
            status: 'blocked',
            $or: [{ userA: userId }, { userB: userId }],
        }).select('userA userB').lean();
        const blockedIds = blockedRelations.map((relation) =>
            String(relation.userA) === userId ? relation.userB : relation.userA
        );
        const users = await User.find({
            _id: { $ne: req.user._id, $nin: blockedIds },
        })
            .select(publicUserFields)
            .sort({ username: 1 })
            .lean();
        res.json(users.map((person) => addPresence(req, person)));
    } catch (err) {
        next(err);
    }
});

router.get('/blocked', async (req, res, next) => {
    try {
        const userId = String(req.user._id);
        const relations = await Friendship.find({
            status: 'blocked',
            blockedBy: userId,
        })
            .populate('userA', publicUserFields)
            .populate('userB', publicUserFields)
            .sort({ updatedAt: -1 })
            .lean();
        res.json(relations.map((relation) => {
            const person = String(relation.userA._id) === userId
                ? relation.userB
                : relation.userA;
            return addPresence(req, person);
        }));
    } catch (err) {
        next(err);
    }
});

router.get('/friends', async (req, res, next) => {
    try {
        const userId = String(req.user._id);
        const friendships = await Friendship.find({
            status: 'accepted',
            $or: [{ userA: userId }, { userB: userId }],
        })
            .populate('userA', publicUserFields)
            .populate('userB', publicUserFields)
            .sort({ updatedAt: -1 })
            .lean();

        res.json(
            friendships.map((friendship) => {
                const friend = String(friendship.userA._id) === userId
                    ? friendship.userB
                    : friendship.userA;
                return {
                    ...addPresence(req, friend),
                    friendshipId: friendship._id,
                    conversationId: conversationIdFor(userId, friend._id),
                };
            })
        );
    } catch (err) {
        next(err);
    }
});

router.get('/requests', async (req, res, next) => {
    try {
        const userId = String(req.user._id);
        const requests = await Friendship.find({
            status: 'pending',
            $or: [{ userA: userId }, { userB: userId }],
        })
            .populate('userA', publicUserFields)
            .populate('userB', publicUserFields)
            .sort({ createdAt: -1 })
            .lean();

        res.json(
            requests.map((request) => {
                const incoming = String(request.requestedBy) !== userId;
                const person = String(request.userA._id) === userId
                    ? request.userB
                    : request.userA;

                return {
                    ...person,
                    requestId: request._id,
                    direction: incoming ? 'incoming' : 'outgoing',
                };
            })
        );
    } catch (err) {
        next(err);
    }
});

router.post('/requests/:userId', async (req, res, next) => {
    try {
        const rawTargetId = req.params.userId;
        if (!mongoose.isValidObjectId(rawTargetId)) {
            return res.status(400).json({ error: 'Invalid user' });
        }
        const targetId = String(new mongoose.Types.ObjectId(rawTargetId));
        if (String(req.user._id) === targetId) {
            return res.status(400).json({ error: 'You cannot add yourself' });
        }

        const target = await User.exists({ _id: targetId });
        if (!target) return res.status(404).json({ error: 'User not found' });

        const [userA, userB] = orderedPair(req.user._id, targetId);
        const existing = await Friendship.findOne({ userA, userB });
        if (existing?.status === 'blocked') {
            return res.status(403).json({ error: 'This user is blocked' });
        }
        if (existing?.status === 'accepted') {
            return res.status(409).json({ error: 'You are already connected' });
        }
        if (existing?.status === 'pending') {
            return res.status(409).json({ error: 'A request is already pending' });
        }

        if (existing) {
            existing.status = 'pending';
            existing.requestedBy = req.user._id;
            await existing.save();
        } else {
            await Friendship.create({
                userA,
                userB,
                requestedBy: req.user._id,
                status: 'pending',
            });
        }

        const io = req.app.get('io');
        io?.to(`user:${targetId}`).emit('people_updated');
        io?.to(`user:${req.user._id}`).emit('people_updated');
        res.status(201).json({ success: true });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(409).json({ error: 'A request is already pending' });
        }
        next(err);
    }
});

router.post('/block/:userId', async (req, res, next) => {
    try {
        const rawTargetId = req.params.userId;
        if (!mongoose.isValidObjectId(rawTargetId)) {
            return res.status(400).json({ error: 'Invalid user' });
        }
        const targetId = String(new mongoose.Types.ObjectId(rawTargetId));
        const userId = String(req.user._id);
        if (userId === targetId) {
            return res.status(400).json({ error: 'You cannot block yourself' });
        }
        if (!(await User.exists({ _id: targetId }))) {
            return res.status(404).json({ error: 'User not found' });
        }

        const [userA, userB] = orderedPair(userId, targetId);
        let relation = await Friendship.findOne({ userA, userB });
        if (relation?.status === 'blocked') {
            return res.status(409).json({
                error: String(relation.blockedBy) === userId
                    ? 'This user is already blocked'
                    : 'This user has blocked you',
            });
        }
        if (relation) {
            relation.status = 'blocked';
            relation.blockedBy = req.user._id;
            relation.requestedBy = req.user._id;
            await relation.save();
        } else {
            relation = await Friendship.create({
                userA,
                userB,
                requestedBy: req.user._id,
                blockedBy: req.user._id,
                status: 'blocked',
            });
        }

        const conversationId = conversationIdFor(userA, userB);
        const io = req.app.get('io');
        io?.in(`conversation:${conversationId}`).socketsLeave(`conversation:${conversationId}`);
        for (const participantId of [userA, userB]) {
            io?.to(`user:${participantId}`).emit('people_updated');
            io?.to(`user:${participantId}`).emit('conversation_blocked', {
                conversationId,
                blockedBy: userId,
            });
        }
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.delete('/block/:userId', async (req, res, next) => {
    try {
        const rawTargetId = req.params.userId;
        if (!mongoose.isValidObjectId(rawTargetId)) {
            return res.status(400).json({ error: 'Invalid user' });
        }
        const targetId = String(new mongoose.Types.ObjectId(rawTargetId));
        const userId = String(req.user._id);
        const [userA, userB] = orderedPair(userId, targetId);
        const relation = await Friendship.findOne({ userA, userB, status: 'blocked' });
        if (!relation) return res.status(404).json({ error: 'Blocked user not found' });
        if (String(relation.blockedBy) !== userId) {
            return res.status(403).json({ error: 'You cannot unblock this user' });
        }

        relation.status = 'rejected';
        relation.blockedBy = undefined;
        await relation.save();
        const io = req.app.get('io');
        io?.to(`user:${userA}`).emit('people_updated');
        io?.to(`user:${userB}`).emit('people_updated');
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.patch('/requests/:requestId', async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.requestId)) {
            return res.status(400).json({ error: 'Invalid request' });
        }
        const { action } = req.body;
        if (action !== 'accept' && action !== 'reject') {
            return res.status(400).json({ error: 'Choose accept or reject' });
        }

        const request = await Friendship.findOne({
            _id: req.params.requestId,
            status: 'pending',
        });
        if (!request) return res.status(404).json({ error: 'Request not found' });
        if (String(request.requestedBy) === String(req.user._id)) {
            return res.status(403).json({ error: 'You cannot respond to your own request' });
        }
        if (![String(request.userA), String(request.userB)].includes(String(req.user._id))) {
            return res.status(403).json({ error: 'You cannot respond to this request' });
        }

        request.status = action === 'accept' ? 'accepted' : 'rejected';
        await request.save();
        const io = req.app.get('io');
        io?.to(`user:${request.requestedBy}`).emit('people_updated');
        io?.to(`user:${req.user._id}`).emit('people_updated');
        res.json({ success: true, status: request.status });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
