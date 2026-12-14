"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
// GET /api/forums/:courseId/threads - List discussion threads
router.get('/:courseId/threads', auth_1.optionalAuth, async (req, res) => {
    try {
        const { courseId } = req.params;
        const store = (await Promise.resolve().then(() => __importStar(require('../db')))).getLocalStore();
        if (!store.forumThreads)
            store.forumThreads = [];
        const threads = store.forumThreads.filter((t) => t.courseId === courseId);
        res.json({ success: true, data: threads });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/forums/:courseId/threads - Create a discussion thread
router.post('/:courseId/threads', auth_1.authenticate, async (req, res) => {
    try {
        const { courseId } = req.params;
        const { title, content, tags } = req.body;
        if (!title || !content) {
            res.status(400).json({ success: false, error: 'Title and content are required' });
            return;
        }
        const store = (await Promise.resolve().then(() => __importStar(require('../db')))).getLocalStore();
        if (!store.forumThreads)
            store.forumThreads = [];
        const thread = {
            id: `th-${Date.now()}`,
            courseId,
            userId: req.user.userId,
            userName: req.user.email.split('@')[0],
            title,
            content,
            tags: tags || [],
            repliesCount: 0,
            createdAt: new Date().toISOString()
        };
        store.forumThreads.unshift(thread);
        (await Promise.resolve().then(() => __importStar(require('../db')))).saveLocalStore(store);
        res.status(201).json({ success: true, data: thread });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/forums/threads/:threadId/replies
router.get('/threads/:threadId/replies', auth_1.optionalAuth, async (req, res) => {
    try {
        const { threadId } = req.params;
        const store = (await Promise.resolve().then(() => __importStar(require('../db')))).getLocalStore();
        if (!store.forumReplies)
            store.forumReplies = [];
        const replies = store.forumReplies.filter((r) => r.threadId === threadId);
        res.json({ success: true, data: replies });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/forums/threads/:threadId/replies
router.post('/threads/:threadId/replies', auth_1.authenticate, async (req, res) => {
    try {
        const { threadId } = req.params;
        const { content } = req.body;
        if (!content) {
            res.status(400).json({ success: false, error: 'Reply content cannot be empty' });
            return;
        }
        const store = (await Promise.resolve().then(() => __importStar(require('../db')))).getLocalStore();
        if (!store.forumReplies)
            store.forumReplies = [];
        const reply = {
            id: `rep-${Date.now()}`,
            threadId,
            userId: req.user.userId,
            userName: req.user.email.split('@')[0],
            role: req.user.role,
            content,
            createdAt: new Date().toISOString()
        };
        store.forumReplies.push(reply);
        // Increment thread replies count
        const t = store.forumThreads?.find((x) => x.id === threadId);
        if (t)
            t.repliesCount = (t.repliesCount || 0) + 1;
        (await Promise.resolve().then(() => __importStar(require('../db')))).saveLocalStore(store);
        res.status(201).json({ success: true, data: reply });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
