"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OTP_EXPIRY_MINUTES = exports.MAX_OTP_ATTEMPTS = exports.lockoutExpiry = exports.otpExpiry = exports.verifyOTPHash = exports.hashOTP = exports.generateOTP = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const OTP_EXPIRY_MINUTES = 10;
exports.OTP_EXPIRY_MINUTES = OTP_EXPIRY_MINUTES;
const MAX_OTP_ATTEMPTS = 5;
exports.MAX_OTP_ATTEMPTS = MAX_OTP_ATTEMPTS;
const LOCKOUT_MINUTES = 30;
function generateOTP() {
    return crypto_1.default.randomInt(100000, 999999).toString();
}
exports.generateOTP = generateOTP;
async function hashOTP(otp) {
    return bcryptjs_1.default.hash(otp, 10);
}
exports.hashOTP = hashOTP;
async function verifyOTPHash(otp, hash) {
    return bcryptjs_1.default.compare(otp, hash);
}
exports.verifyOTPHash = verifyOTPHash;
function otpExpiry() {
    const d = new Date();
    d.setMinutes(d.getMinutes() + OTP_EXPIRY_MINUTES);
    return d;
}
exports.otpExpiry = otpExpiry;
function lockoutExpiry() {
    const d = new Date();
    d.setMinutes(d.getMinutes() + LOCKOUT_MINUTES);
    return d;
}
exports.lockoutExpiry = lockoutExpiry;
