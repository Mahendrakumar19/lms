"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const router = (0, express_1.Router)();
// Admit Cards & Proctoring Security
router.get('/student/admit-card/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.get('/student/exam/validate-token/:token', async (req, res) => { });
router.post('/student/exam/validate-device', async (req, res) => { });
router.get('/student/exam/check-vpn-proxy', async (req, res) => { });
router.get('/student/exam/start/:token', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
router.post('/student/exam/:attemptId/proctoring-events', auth_1.authenticate, role_1.requireStudent, async (req, res) => { });
exports.default = router;
