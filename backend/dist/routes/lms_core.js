"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const router = (0, express_1.Router)();
// Courses, Enrollments, Progress
router.get('/courses', async (req, res) => { });
router.get('/courses/:id', async (req, res) => { });
router.get('/courses/:id/sections', async (req, res) => { });
router.get('/enrollments/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.post('/enrollments', auth_1.authenticate, async (req, res) => { });
router.get('/progress/:courseId', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.post('/progress', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.get('/analytics/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
exports.default = router;
