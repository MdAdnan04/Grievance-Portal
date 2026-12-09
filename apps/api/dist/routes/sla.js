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
const sla_1 = require("../services/sla");
const router = (0, express_1.Router)();
router.get('/breaches', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { page = 1, limit = 20, tier, acknowledged } = zod_1.z.object({
        page: zod_1.z.coerce.number().positive().default(1),
        limit: zod_1.z.coerce.number().positive().max(100).default(20),
        tier: zod_1.z.enum(['L1', 'L2', 'L3']).optional(),
        acknowledged: zod_1.z.coerce.boolean().optional(),
    }).parse(req.query);
    const userId = req.user.userId;
    const userRole = req.user.role;
    let departmentId;
    if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
        const user = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
        departmentId = user?.departmentId ?? undefined;
    }
    const where = {};
    if (departmentId)
        where.ticket = { departmentId };
    if (tier)
        where.tier = tier;
    if (acknowledged !== undefined)
        where.acknowledgedAt = acknowledged ? { not: null } : null;
    const [breaches, total] = await Promise.all([
        prisma_1.default.slaBreach.findMany({
            where,
            include: {
                ticket: { select: { id: true, ticketNumber: true, title: true, status: true, department: { select: { name: true } } } },
                acknowledgedBy: { select: { id: true, name: true } },
            },
            orderBy: { breachedAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.slaBreach.count({ where }),
    ]);
    res.json({ breaches, total, page, limit, totalPages: Math.ceil(total / limit) });
}));
router.patch('/breaches/:id/acknowledge', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const breach = await prisma_1.default.slaBreach.update({
        where: { id },
        data: { acknowledgedAt: new Date(), acknowledgedById: req.user.userId },
        include: { ticket: true },
    });
    res.json({ breach });
}));
router.post('/check', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    await (0, sla_1.checkSlaBreaches)();
    res.json({ message: 'SLA breach check completed' });
}));
router.post('/tickets/:id/pause', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    await (0, sla_1.pauseSlaClock)(id);
    res.json({ message: 'SLA clock paused' });
}));
router.post('/tickets/:id/resume', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    await (0, sla_1.resumeSlaClock)(id);
    res.json({ message: 'SLA clock resumed' });
}));
router.get('/tickets/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id },
        select: { id: true, ticketNumber: true, slaDueAt: true, slaPausedAt: true, slaBreachLevel: true, status: true },
    });
    if (!ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    const breaches = await prisma_1.default.slaBreach.findMany({
        where: { ticketId: id },
        orderBy: { breachedAt: 'desc' },
    });
    res.json({ ticket, breaches });
}));
exports.default = router;
//# sourceMappingURL=sla.js.map