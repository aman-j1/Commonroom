const express = require('express');
const mongoose = require('mongoose');
const Group = require('../models/Group');
const Friendship = require('../models/Friendship');

const router = express.Router();
const publicUserFields = 'username about bio avatarUrl createdAt';

function isOnline(req, userId) {
    return Boolean(req.app.get('presence')?.has(String(userId)));
}

function presentGroup(req, group) {
    const members = group.members.map((member) => ({
        ...member,
        isOnline: isOnline(req, member._id),
    }));

    return {
        _id: group._id,
        conversationId: group.conversationId,
        name: group.name,
        members,
        memberCount: members.length,
        createdBy: group.createdBy,
        updatedAt: group.updatedAt,
        type: 'group',
    };
}

router.get('/', async (req, res, next) => {
    try {
        const groups = await Group.find({ members: req.user._id })
            .populate('members', publicUserFields)
            .sort({ updatedAt: -1 })
            .lean();
        res.json(groups.map((group) => presentGroup(req, group)));
    } catch (err) {
        next(err);
    }
});

router.post('/', async (req, res, next) => {
    try {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        const rawMemberIds = Array.isArray(req.body.memberIds) ? req.body.memberIds : [];
        if (name.length < 1 || name.length > 50) {
            return res.status(400).json({ error: 'Group name must be 1 to 50 characters' });
        }
        if (
            rawMemberIds.length < 1 ||
            rawMemberIds.length > 49 ||
            rawMemberIds.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id))
        ) {
            return res.status(400).json({ error: 'Choose between 1 and 49 friends for your group' });
        }

        const memberIds = [...new Set(rawMemberIds.map((id) =>
            String(new mongoose.Types.ObjectId(id))
        ))];
        if (memberIds.length !== rawMemberIds.length) {
            return res.status(400).json({ error: 'A friend can only be selected once' });
        }
        if (memberIds.includes(String(req.user._id))) {
            return res.status(400).json({ error: 'You are already included in the group' });
        }

        const allowedFriendships = await Friendship.find({
            status: 'accepted',
            $or: memberIds.map((memberId) => {
                const [userA, userB] = [String(req.user._id), memberId].sort();
                return { userA, userB };
            }),
        }).select('userA userB');

        const acceptedIds = new Set(
            allowedFriendships.map((friendship) =>
                String(friendship.userA) === String(req.user._id)
                    ? String(friendship.userB)
                    : String(friendship.userA)
            )
        );
        if (memberIds.some((memberId) => !acceptedIds.has(memberId))) {
            return res.status(403).json({ error: 'Groups can include accepted friends only' });
        }

        const group = new Group({
            name,
            members: [req.user._id, ...memberIds],
            createdBy: req.user._id,
        });
        group.conversationId = `group:${group._id}`;
        await group.save();

        const savedGroup = await Group.findById(group._id)
            .populate('members', publicUserFields)
            .lean();
        const io = req.app.get('io');
        for (const memberId of [String(req.user._id), ...memberIds]) {
            io?.to(`user:${memberId}`).emit('groups_updated');
        }

        res.status(201).json({ group: presentGroup(req, savedGroup) });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
