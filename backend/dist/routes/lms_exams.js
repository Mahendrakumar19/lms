"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const router = (0, express_1.Router)();
// Quizzes, Assignments, Results
router.get('/courses/:courseId/quizzes', async (req, res) => { });
router.post('/courses/:courseId/quizzes', async (req, res) => { });
router.get('/courses/:courseId/assignments', async (req, res) => { });
router.post('/courses/:courseId/assignments', async (req, res) => { });
router.get('/mains/tests', async (req, res) => { });
router.get('/mains/submissions/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.get('/exams/modules', async (req, res) => { });
router.get('/exams/student/modules', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
exports.default = router;
