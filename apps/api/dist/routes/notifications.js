"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const errorHandler_1 = require("../middleware/errorHandler");
const auth_1 = require("../middleware/auth");
const prisma_1 = __importDefault(require("../lib/prisma"));
const router = (0, express_1.Router)();
router.get('/', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { page = 1, limit = 20, unreadOnly } = zod_1.z.object({
        page: zod_1.z.coerce.number().positive().default(1),
        limit: zod_1.z.coerce.number().positive().max(100).default(20),
        unreadOnly: zod_1.z.coerce.boolean().default(false),
    }).parse(req.query);
    const where = { userId: req.user.userId };
    if (unreadOnly)
        where.readAt = null;
    const [notifications, total, unreadCount] = await Promise.all([
        prisma_1.default.notification.findMany({
            where,
            include: { ticket: { select: { id: true, ticketNumber: true, title: true } } },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.notification.count({ where }),
        prisma_1.default.notification.count({ where: { userId: req.user.userId, readAt: null } }),
    ]);
    res.json({ notifications, total, unreadCount, page, limit, totalPages: Math.ceil(total / limit) });
}));
router.patch('/:id/read', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const notification = await prisma_1.default.notification.findUnique({ where: { id } });
    if (!notification)
        throw new errorHandler_1.AppError(404, 'Notification not found');
    if (notification.userId !== req.user.userId)
        throw new errorHandler_1.AppError(403, 'Access denied');
    await prisma_1.default.notification.update({ where: { id }, data: { readAt: new Date() } });
    res.json({ message: 'Marked as read' });
}));
router.patch('/read-all', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await prisma_1.default.notification.updateMany({
        where: { userId: req.user.userId, readAt: null },
        data: { readAt: new Date() },
    });
    res.json({ message: 'All notifications marked as read' });
}));
router.delete('/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const notification = await prisma_1.default.notification.findUnique({ where: { id } });
    if (!notification)
        throw new errorHandler_1.AppError(404, 'Notification not found');
    if (notification.userId !== req.user.userId)
        throw new errorHandler_1.AppError(403, 'Access denied');
    await prisma_1.default.notification.delete({ where: { id } });
    res.json({ message: 'Notification deleted' });
}));
exports.default = router;
//# sourceMappingURL=notifications.js.map