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
router.get('/', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const departments = await prisma_1.default.department.findMany({
        where: { isActive: true },
        include: {
            categories: { where: { isActive: true }, select: { id: true, slug: true, name: true, icon: true } },
            _count: { select: { tickets: { where: { canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } } } },
        },
        orderBy: { name: 'asc' },
    });
    res.json({ departments });
}));
router.get('/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const department = await prisma_1.default.department.findUnique({
        where: { id },
        include: {
            categories: { where: { isActive: true } },
            slaPolicies: { where: { isActive: true } },
            users: { where: { isActive: true, role: { in: ['FIELD_CREW', 'DEPT_SUPERVISOR', 'DEPT_HEAD'] } }, select: { id: true, name: true, role: true, phone: true } },
        },
    });
    if (!department)
        throw new errorHandler_1.AppError(404, 'Department not found');
    res.json({ department });
}));
router.post('/', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = validators_1.departmentSchema.parse(req.body);
    const department = await prisma_1.default.department.create({ data });
    res.status(201).json({ department });
}));
router.patch('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.departmentSchema.partial().parse(req.body);
    const department = await prisma_1.default.department.update({
        where: { id },
        data,
    });
    res.json({ department });
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    await prisma_1.default.department.update({ where: { id }, data: { isActive: false } });
    res.json({ message: 'Department deactivated' });
}));
exports.default = router;
//# sourceMappingURL=departments.js.map