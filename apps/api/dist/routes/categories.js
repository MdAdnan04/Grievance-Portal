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
    const { departmentId } = req.query;
    const where = { isActive: true };
    if (departmentId)
        where.departmentId = departmentId;
    const categories = await prisma_1.default.category.findMany({
        where,
        include: { department: { select: { id: true, name: true, slug: true } }, slaPolicies: { where: { isActive: true } } },
        orderBy: { name: 'asc' },
    });
    res.json({ categories });
}));
router.get('/:id', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const category = await prisma_1.default.category.findUnique({
        where: { id },
        include: { department: true, slaPolicies: { where: { isActive: true } } },
    });
    if (!category)
        throw new errorHandler_1.AppError(404, 'Category not found');
    res.json({ category });
}));
router.post('/', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = validators_1.categorySchema.parse(req.body);
    const category = await prisma_1.default.category.create({ data });
    res.status(201).json({ category });
}));
router.patch('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.categorySchema.partial().parse(req.body);
    const category = await prisma_1.default.category.update({ where: { id }, data });
    res.json({ category });
}));
router.delete('/:id', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    await prisma_1.default.category.update({ where: { id }, data: { isActive: false } });
    res.json({ message: 'Category deactivated' });
}));
router.get('/:id/sla', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const policies = await prisma_1.default.slaPolicy.findMany({
        where: { categoryId: id, isActive: true },
        orderBy: { priority: 'asc' },
    });
    res.json({ policies });
}));
router.post('/:id/sla', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.slaPolicySchema.parse({ ...req.body, categoryId: id });
    const policy = await prisma_1.default.slaPolicy.upsert({
        where: { categoryId_priority: { categoryId: id, priority: data.priority } },
        update: data,
        create: data,
    });
    res.json({ policy });
}));
router.delete('/:id/sla/:priority', auth_1.authenticate, (0, auth_1.authorize)('ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id, priority } = zod_1.z.object({ id: zod_1.z.string().uuid(), priority: zod_1.z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']) }).parse(req.params);
    await prisma_1.default.slaPolicy.update({
        where: { categoryId_priority: { categoryId: id, priority } },
        data: { isActive: false },
    });
    res.json({ message: 'SLA policy deactivated' });
}));
exports.default = router;
//# sourceMappingURL=categories.js.map