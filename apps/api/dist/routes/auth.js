"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const errorHandler_1 = require("../middleware/errorHandler");
const auth_1 = require("../middleware/auth");
const validators_1 = require("../utils/validators");
const prisma_1 = __importDefault(require("../lib/prisma"));
const notifications_1 = require("../services/notifications");
const router = (0, express_1.Router)();
const generateOtp = () => Math.floor(100000 + Math.random() * 900000).toString();
router.post('/send-otp', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { phone, purpose } = zod_1.z.object({ phone: validators_1.phoneSchema, purpose: zod_1.z.enum(['login', 'register', 'verify']).default('login') }).parse(req.body);
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await prisma_1.default.otpCode.create({
        data: { phone, code, purpose, expiresAt },
    });
    await (0, notifications_1.sendSMS)(phone, `Your civic portal verification code is: ${code}. Valid for 10 minutes.`);
    res.json({ message: 'OTP sent successfully' });
}));
router.post('/verify-otp', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { phone, code, purpose } = validators_1.otpSchema.parse(req.body);
    const otp = await prisma_1.default.otpCode.findFirst({
        where: { phone, code, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
    });
    if (!otp) {
        throw new errorHandler_1.AppError(400, 'Invalid or expired OTP', 'INVALID_OTP');
    }
    await prisma_1.default.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
    let user = await prisma_1.default.user.findUnique({ where: { phone } });
    if (!user) {
        user = await prisma_1.default.user.create({
            data: { phone, name: `User ${phone.slice(-4)}`, phoneVerifiedAt: new Date() },
        });
        await (0, notifications_1.createInAppNotification)(user.id, 'WELCOME', 'Welcome to Civic Portal', 'Your account has been created. Start reporting issues in your community!', undefined, ['IN_APP', 'PUSH']);
    }
    else {
        await prisma_1.default.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date(), lastLoginAt: new Date() } });
    }
    const payload = { userId: user.id, phone: user.phone, role: user.role };
    const accessToken = (0, auth_1.generateAccessToken)(payload);
    const refreshToken = (0, auth_1.generateRefreshToken)(payload);
    res.json({
        user: { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl },
        accessToken,
        refreshToken,
    });
}));
router.post('/refresh', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { refreshToken } = zod_1.z.object({ refreshToken: zod_1.z.string() }).parse(req.body);
    const payload = jsonwebtoken_1.default.verify(refreshToken, process.env.JWT_SECRET);
    if (payload.type !== 'refresh')
        throw new errorHandler_1.AppError(401, 'Invalid token type');
    const user = await prisma_1.default.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive)
        throw new errorHandler_1.AppError(401, 'User not found or inactive');
    const newPayload = { userId: user.id, phone: user.phone, role: user.role };
    const accessToken = (0, auth_1.generateAccessToken)(newPayload);
    const newRefreshToken = (0, auth_1.generateRefreshToken)(newPayload);
    res.json({ accessToken, refreshToken: newRefreshToken });
}));
router.get('/me', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const user = await prisma_1.default.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true },
    });
    res.json({ user });
}));
router.put('/me', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = validators_1.userSchema.partial().parse(req.body);
    const user = await prisma_1.default.user.update({
        where: { id: req.user.userId },
        data,
        select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true },
    });
    res.json({ user });
}));
router.post('/push-subscription', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = zod_1.z.object({ endpoint: zod_1.z.string().url(), p256dhKey: zod_1.z.string(), authKey: zod_1.z.string(), userAgent: zod_1.z.string().optional() }).parse(req.body);
    await prisma_1.default.pushSubscription.upsert({
        where: { userId_endpoint: { userId: req.user.userId, endpoint: data.endpoint } },
        update: { p256dhKey: data.p256dhKey, authKey: data.authKey, userAgent: data.userAgent },
        create: { userId: req.user.userId, ...data },
    });
    res.json({ message: 'Push subscription saved' });
}));
router.delete('/push-subscription', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { endpoint } = zod_1.z.object({ endpoint: zod_1.z.string().url() }).parse(req.body);
    await prisma_1.default.pushSubscription.deleteMany({
        where: { userId: req.user.userId, endpoint },
    });
    res.json({ message: 'Push subscription removed' });
}));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
exports.default = router;
//# sourceMappingURL=auth.js.map