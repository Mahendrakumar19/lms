"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const dbPostgres_1 = require("../dbPostgres");
const role_1 = require("../middleware/role");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
// GET /api/faculties - List all faculty members
router.get('/', async (req, res) => {
    try {
        const faculty = await dbPostgres_1.lmsDB.getFaculty();
        res.json({ success: true, data: faculty });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/faculties - Admin create faculty
router.post('/', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const faculty = await dbPostgres_1.lmsDB.createFaculty(req.body);
        res.status(201).json({ success: true, data: faculty });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/faculties/:id - Admin update faculty
router.put('/:id', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { id: rawId } = req.params;
        const id = Array.isArray(rawId) ? rawId[0] : rawId;
        await dbPostgres_1.lmsDB.updateFaculty(id, req.body);
        res.json({ success: true, message: 'Faculty updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/faculties/:id - Admin delete faculty
router.delete('/:id', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { id: rawId } = req.params;
        const id = Array.isArray(rawId) ? rawId[0] : rawId;
        await dbPostgres_1.lmsDB.deleteFaculty(id);
        res.json({ success: true, message: 'Faculty deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
