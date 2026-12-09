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
const router = (0, express_1.Router)();
router.get('/', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { page = 1, limit = 20, role, isActive, search } = zod_1.z.object({
        page: zod_1.z.coerce.number().positive().default(1),
        limit: zod_1.z.coerce.number().positive().max(100).default(20),
        role: zod_1.z.string().optional(),
        isActive: zod_1.z.coerce.boolean().optional(),
        search: zod_1.z.string().optional(),
    }).parse(req.query);
    const where = {};
    if (role)
        where.role = role;
    if (isActive !== undefined)
        where.isActive = isActive;
    if (search) {
        where.OR = [
            { name: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search } },
            { email: { contains: search, mode: 'insensitive' } },
        ];
    }
    const [users, total] = await Promise.all([
        prisma_1.default.user.findMany({
            where,
            select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true, lastLoginAt: true },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma_1.default.user.count({ where }),
    ]);
    res.json({ users, total, page, limit, totalPages: Math.ceil(total / limit) });
}));
router.get('/field-crews', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { departmentId } = req.query;
    const where = { role: 'FIELD_CREW', isActive: true };
    if (departmentId)
        where.departmentId = departmentId;
    const crews = await prisma_1.default.user.findMany({
        where,
        select: { id: true, name: true, phone: true, avatarUrl: true, departmentId: true },
        orderBy: { name: 'asc' },
    });
    res.json({ crews });
}));
router.get('/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const userId = req.user.userId;
    const userRole = req.user.role;
    if (userRole === 'CITIZEN' && userId !== id) {
        throw new errorHandler_1.AppError(403, 'Access denied');
    }
    const user = await prisma_1.default.user.findUnique({
        where: { id },
        select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true, lastLoginAt: true },
    });
    if (!user)
        throw new errorHandler_1.AppError(404, 'User not found');
    res.json({ user });
}));
router.patch('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.userSchema.partial().parse(req.body);
    const user = await prisma_1.default.user.update({
        where: { id },
        data,
        select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true },
    });
    res.json({ user });
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    await prisma_1.default.user.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
    res.json({ message: 'User deactivated' });
}));
exports.default = router;
//# sourceMappingURL=users.js.map