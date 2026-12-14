"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
// GET /api/chats/:courseId/messages - Get recent messages for a course chat room
router.get('/:courseId/messages', auth_1.authenticate, async (req, res) => {
    try {
        const { courseId: rawCourseId } = req.params;
        const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
        const limit = Number(req.query.limit) || 50;
        const messages = await dbPostgres_1.lmsDB.getChatMessages(courseId, limit);
        res.json({ success: true, data: messages });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/chats/:courseId/messages - Post a chat message
router.post('/:courseId/messages', auth_1.authenticate, async (req, res) => {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const { message } = req.body;
    if (!message || !message.trim()) {
        res.status(400).json({ success: false, error: 'Message cannot be empty.' });
        return;
    }
    try {
        const msg = await dbPostgres_1.lmsDB.createChatMessage({
            courseId,
            userId: req.user.userId,
            message: message.trim()
        });
        res.status(201).json({ success: true, data: msg });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
