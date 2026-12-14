"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refreshTokenExpiry = exports.generateSessionId = exports.verifyRefreshToken = exports.verifyAccessToken = exports.signRefreshToken = exports.signAccessToken = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const uuid_1 = require("uuid");
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'twelve_edu_access_secret_change_in_production_64chars';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'twelve_edu_refresh_secret_change_in_production_64chars';
const ACCESS_EXPIRY = (process.env.JWT_ACCESS_EXPIRY || '30d');
const REFRESH_EXPIRY = (process.env.JWT_REFRESH_EXPIRY || '30d');
function signAccessToken(payload) {
    return jsonwebtoken_1.default.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRY });
}
exports.signAccessToken = signAccessToken;
function signRefreshToken(payload) {
    return jsonwebtoken_1.default.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY });
}
exports.signRefreshToken = signRefreshToken;
function verifyAccessToken(token) {
    return jsonwebtoken_1.default.verify(token, ACCESS_SECRET);
}
exports.verifyAccessToken = verifyAccessToken;
function verifyRefreshToken(token) {
    return jsonwebtoken_1.default.verify(token, REFRESH_SECRET);
}
exports.verifyRefreshToken = verifyRefreshToken;
function generateSessionId() {
    return (0, uuid_1.v4)();
}
exports.generateSessionId = generateSessionId;
function refreshTokenExpiry() {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d;
}
exports.refreshTokenExpiry = refreshTokenExpiry;
