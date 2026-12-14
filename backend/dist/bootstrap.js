"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateEmailEnv = exports.initEnv = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
let _envLoaded = false;
function initEnv() {
    if (_envLoaded)
        return;
    const candidatePaths = [
        process.env.DOTENV_CONFIG_PATH,
        path_1.default.resolve(process.cwd(), '.env'),
        path_1.default.resolve(process.cwd(), '../.env'),
        path_1.default.resolve(__dirname, '.env'),
        path_1.default.resolve(__dirname, '../.env'),
    ].filter(Boolean);
    let loaded = false;
    for (const envPath of candidatePaths) {
        if (fs_1.default.existsSync(envPath)) {
            dotenv_1.default.config({ path: envPath });
            loaded = true;
            break;
        }
    }
    if (!loaded) {
        dotenv_1.default.config();
    }
    _envLoaded = true;
}
exports.initEnv = initEnv;
initEnv();
function validateEmailEnv() {
    initEnv();
    const emailSet = Boolean(process.env.ZOHO_EMAIL && process.env.ZOHO_EMAIL.trim().length > 0);
    const passSet = Boolean(process.env.ZOHO_PASSWORD && process.env.ZOHO_PASSWORD.trim().length > 0);
    return { emailSet, passSet };
}
exports.validateEmailEnv = validateEmailEnv;
