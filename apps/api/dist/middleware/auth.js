"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionalAuth = void 0;
exports.generateAccessToken = generateAccessToken;
exports.generateRefreshToken = generateRefreshToken;
exports.verifyToken = verifyToken;
exports.authenticate = authenticate;
exports.authorize = authorize;
exports.authorizeResource = authorizeResource;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
const prisma_1 = __importDefault(require("../lib/prisma"));
const env = (0, config_1.getEnv)();
function generateAccessToken(payload) {
    return jsonwebtoken_1.default.sign({ ...payload, type: 'access' }, env.JWT_SECRET, {
        expiresIn: env.JWT_EXPIRES_IN,
    });
}
function generateRefreshToken(payload) {
    return jsonwebtoken_1.default.sign({ ...payload, type: 'refresh' }, env.JWT_SECRET, {
        expiresIn: env.JWT_REFRESH_EXPIRES_IN,
    });
}
function verifyToken(token) {
    try {
        return jsonwebtoken_1.default.verify(token, env.JWT_SECRET);
    }
    catch {
        return null;
    }
}
async function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    const token = authHeader.substring(7);
    const payload = verifyToken(token);
    if (!payload || payload.type !== 'access') {
        res.status(401).json({ error: 'Invalid or expired token' });
        return;
    }
    const user = await prisma_1.default.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, phone: true, email: true, name: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
        res.status(401).json({ error: 'User not found or inactive' });
        return;
    }
    req.user = payload;
    req.userRecord = user;
    next();
}
function authorize(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        if (!roles.includes(req.user.role)) {
            res.status(403).json({ error: 'Insufficient permissions' });
            return;
        }
        next();
    };
}
function authorizeResource(ownerField = 'createdById') {
    return async (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        if (['ADMIN', 'CITY_AUDITOR'].includes(req.user.role)) {
            next();
            return;
        }
        const resourceId = req.params.id || req.params.ticketId;
        if (!resourceId) {
            res.status(400).json({ error: 'Resource ID required' });
            return;
        }
        next();
    };
}
const optionalAuth = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        next();
        return;
    }
    const token = authHeader.substring(7);
    const payload = verifyToken(token);
    if (payload && payload.type === 'access') {
        const user = await prisma_1.default.user.findUnique({
            where: { id: payload.userId },
            select: { id: true, phone: true, email: true, name: true, role: true, isActive: true },
        });
        if (user && user.isActive) {
            req.user = payload;
            req.userRecord = user;
        }
    }
    next();
};
exports.optionalAuth = optionalAuth;
//# sourceMappingURL=auth.js.map