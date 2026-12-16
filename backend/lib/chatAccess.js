const mongoose = require('mongoose');
const Friendship = require('../models/Friendship');
const Group = require('../models/Group');

function directParticipants(conversationId) {
    if (typeof conversationId !== 'string') return null;

    const participants = conversationId.split('_');
    if (
        participants.length !== 2 ||
        !participants.every((id) => mongoose.isValidObjectId(id)) ||
        participants[0] === participants[1]
    ) {
        return null;
    }

    return participants.sort();
}

function conversationIdFor(firstUserId, secondUserId) {
    return [String(firstUserId), String(secondUserId)].sort().join('_');
}

async function conversationParticipants(conversationId) {
    const participants = directParticipants(conversationId);
    if (participants) return participants;

    if (typeof conversationId !== 'string' || !conversationId.startsWith('group:')) return null;
    const groupId = conversationId.slice('group:'.length);
    if (!mongoose.isValidObjectId(groupId)) return null;

    const group = await Group.findById(groupId).select('members').lean();
    return group ? group.members.map(String) : null;
}

async function hasConversationAccess(userId, conversationId) {
    const participants = await conversationParticipants(conversationId);
    if (!participants || !participants.includes(String(userId))) return false;

    const direct = directParticipants(conversationId);
    if (!direct) return true;

    return Boolean(
        await Friendship.exists({
            userA: direct[0],
            userB: direct[1],
            status: 'accepted',
        })
    );
}

module.exports = {
    conversationIdFor,
    conversationParticipants,
    hasConversationAccess,
};
