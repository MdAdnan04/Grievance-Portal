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
router.get('/overview', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.userId;
    const userRole = req.user.role;
    let departmentId;
    if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
        const user = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
        departmentId = user?.departmentId ?? undefined;
    }
    const where = departmentId ? { departmentId } : {};
    const [totalTickets, openTickets, triageQueue, assignedToMe, pendingVerification, slaBreaches, closedToday, avgResolutionHours,] = await Promise.all([
        prisma_1.default.ticket.count({ where: { ...where, canonicalTicketId: null } }),
        prisma_1.default.ticket.count({ where: { ...where, canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
        prisma_1.default.ticket.count({ where: { ...where, status: 'TRIAGE_QUEUE' } }),
        prisma_1.default.ticket.count({ where: { ...where, assignedCrewId: userId, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
        prisma_1.default.ticket.count({ where: { ...where, status: 'PENDING_CITIZEN_VERIFICATION' } }),
        prisma_1.default.ticket.count({ where: { ...where, slaDueAt: { lt: new Date() }, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
        prisma_1.default.ticket.count({ where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }),
        prisma_1.default.ticket.aggregate({
            where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
            _avg: {},
        }),
    ]);
    let avgResolution = 0;
    if (avgResolutionHours._avg) {
        const closedTickets = await prisma_1.default.ticket.findMany({
            where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
            select: { createdAt: true, closedAt: true },
        });
        if (closedTickets.length > 0) {
            avgResolution = closedTickets.reduce((sum, t) => sum + (t.closedAt.getTime() - t.createdAt.getTime()) / (1000 * 60 * 60), 0) / closedTickets.length;
        }
    }
    const ticketsByStatus = await prisma_1.default.ticket.groupBy({
        by: ['status'],
        where: { ...where, canonicalTicketId: null },
        _count: true,
    });
    const ticketsByPriority = await prisma_1.default.ticket.groupBy({
        by: ['priority'],
        where: { ...where, canonicalTicketId: null },
        _count: true,
    });
    const ticketsByCategory = await prisma_1.default.ticket.groupBy({
        by: ['categoryId'],
        where: { ...where, canonicalTicketId: null },
        _count: true,
    });
    const categories = await prisma_1.default.category.findMany({
        where: { id: { in: ticketsByCategory.map(t => t.categoryId).filter(Boolean) } },
        select: { id: true, name: true },
    });
    res.json({
        stats: {
            totalTickets,
            openTickets,
            triageQueue,
            assignedToMe,
            pendingVerification,
            slaBreaches,
            closedToday,
            avgResolutionHours: Math.round(avgResolution * 100) / 100,
        },
        byStatus: ticketsByStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
        byPriority: ticketsByPriority.reduce((acc, p) => ({ ...acc, [p.priority]: p._count }), {}),
        byCategory: ticketsByCategory.map(t => ({
            categoryId: t.categoryId,
            name: categories.find(c => c.id === t.categoryId)?.name || 'Unknown',
            count: t._count,
        })),
    });
}));
router.get('/map', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.userId;
    const userRole = req.user.role;
    let departmentId;
    if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
        const user = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
        departmentId = user?.departmentId ?? undefined;
    }
    const { status, bounds } = zod_1.z.object({
        status: zod_1.z.string().optional(),
        bounds: zod_1.z.string().optional(),
    }).parse(req.query);
    const where = { canonicalTicketId: null };
    if (departmentId)
        where.departmentId = departmentId;
    if (status)
        where.status = status;
    const tickets = await prisma_1.default.ticket.findMany({
        where,
        select: {
            id: true,
            ticketNumber: true,
            title: true,
            status: true,
            priority: true,
            location: true,
            category: { select: { name: true, icon: true, slug: true } },
            department: { select: { name: true, slug: true } },
            createdAt: true,
            slaDueAt: true,
            reportCount: true,
        },
        take: 500,
    });
    const geoJson = {
        type: 'FeatureCollection',
        features: tickets.map((t) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [t.location.coordinates[0], t.location.coordinates[1]] },
            properties: {
                id: t.id,
                ticketNumber: t.ticketNumber,
                title: t.title,
                status: t.status,
                priority: t.priority,
                category: t.category,
                department: t.department,
                createdAt: t.createdAt,
                slaDueAt: t.slaDueAt,
                reportCount: t.reportCount,
            },
        })),
    };
    res.json(geoJson);
}));
router.get('/heatmap', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.userId;
    const userRole = req.user.role;
    let departmentId;
    if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
        const user = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
        departmentId = user?.departmentId ?? undefined;
    }
    const { categoryId, days = 30 } = zod_1.z.object({
        categoryId: zod_1.z.string().uuid().optional(),
        days: zod_1.z.coerce.number().positive().max(365).default(30),
    }).parse(req.query);
    const where = {
        canonicalTicketId: null,
        createdAt: { gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) },
    };
    if (departmentId)
        where.departmentId = departmentId;
    if (categoryId)
        where.categoryId = categoryId;
    const tickets = await prisma_1.default.ticket.findMany({
        where,
        select: { location: true, priority: true, reportCount: true },
    });
    const heatPoints = tickets.map((t) => ({
        lat: t.location.coordinates[1],
        lng: t.location.coordinates[0],
        weight: (t.priority === 'CRITICAL' ? 4 : t.priority === 'HIGH' ? 3 : t.priority === 'STANDARD' ? 2 : 1) * (1 + t.reportCount * 0.5),
    }));
    res.json({ points: heatPoints, count: tickets.length });
}));
router.get('/department-scorecard', auth_1.authenticate, (0, auth_1.authorize)('DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { departmentId, periodStart, periodEnd } = zod_1.z.object({
        departmentId: zod_1.z.string().uuid().optional(),
        periodStart: zod_1.z.string().datetime().optional(),
        periodEnd: zod_1.z.string().datetime().optional(),
    }).parse(req.query);
    const where = {};
    if (departmentId)
        where.departmentId = departmentId;
    const departments = await prisma_1.default.department.findMany({ where: { ...where, isActive: true } });
    const start = periodStart ? new Date(periodStart) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const end = periodEnd ? new Date(periodEnd) : new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
    const scorecards = await Promise.all(departments.map(async (dept) => {
        const score = await (0, sla_1.getDepartmentScore)(dept.id, start, end);
        return { department: dept, score, period: { start, end } };
    }));
    res.json({ scorecards });
}));
router.get('/repeat-failures', auth_1.authenticate, (0, auth_1.authorize)('CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { page = 1, limit = 20, confirmed } = zod_1.z.object({
        page: zod_1.z.coerce.number().positive().default(1),
        limit: zod_1.z.coerce.number().positive().max(100).default(20),
        confirmed: zod_1.z.coerce.boolean().optional(),
    }).parse(req.query);
    const where = {};
    if (confirmed !== undefined)
        where.isConfirmed = confirmed;
    const [repeatFailures, total] = await Promise.all([
        prisma_1.default.repeatFailure.findMany({
            where,
            include: {
                originalTicket: { select: { id: true, ticketNumber: true, title: true, department: { select: { name: true } } } },
                newTicket: { select: { id: true, ticketNumber: true, title: true, department: { select: { name: true } } } },
                responsibleCrew: { select: { id: true, name: true } },
                responsibleDepartment: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.repeatFailure.count({ where }),
    ]);
    res.json({ repeatFailures, total, page, limit, totalPages: Math.ceil(total / limit) });
}));
router.patch('/repeat-failures/:id/confirm', auth_1.authenticate, (0, auth_1.authorize)('CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const { penaltyPoints } = zod_1.z.object({ penaltyPoints: zod_1.z.number().int().min(0).max(100).default(10) }).parse(req.body);
    const repeatFailure = await prisma_1.default.repeatFailure.update({
        where: { id },
        data: { isConfirmed: true, confirmedAt: new Date(), penaltyPoints },
    });
    if (repeatFailure.responsibleDepartmentId) {
        const deptScores = await prisma_1.default.departmentScore.findMany({
            where: { departmentId: repeatFailure.responsibleDepartmentId },
            orderBy: { periodStart: 'desc' },
            take: 1,
        });
        if (deptScores[0]) {
            await prisma_1.default.departmentScore.update({
                where: { id: deptScores[0].id },
                data: { repeatFailurePenalty: { increment: penaltyPoints } },
            });
        }
    }
    res.json({ repeatFailure });
}));
router.get('/audit-logs', auth_1.authenticate, (0, auth_1.authorize)('CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { page = 1, limit = 50, userId, resourceType, action, fromDate, toDate } = zod_1.z.object({
        page: zod_1.z.coerce.number().positive().default(1),
        limit: zod_1.z.coerce.number().positive().max(200).default(50),
        userId: zod_1.z.string().uuid().optional(),
        resourceType: zod_1.z.string().optional(),
        action: zod_1.z.string().optional(),
        fromDate: zod_1.z.string().datetime().optional(),
        toDate: zod_1.z.string().datetime().optional(),
    }).parse(req.query);
    const where = {};
    if (userId)
        where.userId = userId;
    if (resourceType)
        where.resourceType = resourceType;
    if (action)
        where.action = action;
    if (fromDate || toDate) {
        where.createdAt = {};
        if (fromDate)
            where.createdAt.gte = new Date(fromDate);
        if (toDate)
            where.createdAt.lte = new Date(toDate);
    }
    const [logs, total] = await Promise.all([
        prisma_1.default.auditLog.findMany({
            where,
            include: { user: { select: { id: true, name: true, role: true } } },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.auditLog.count({ where }),
    ]);
    res.json({ logs, total, page, limit, totalPages: Math.ceil(total / limit) });
}));
exports.default = router;
//# sourceMappingURL=dashboard.js.map