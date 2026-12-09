import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import { categorySchema, slaPolicySchema } from '../utils/validators';
import prisma from '../lib/prisma';

const router = Router();

router.get('/', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { departmentId } = req.query;
  
  const where: any = { isActive: true };
  if (departmentId) where.departmentId = departmentId;
  
  const categories = await prisma.category.findMany({
    where,
    include: { department: { select: { id: true, name: true, slug: true } }, slaPolicies: { where: { isActive: true } } },
    orderBy: { name: 'asc' },
  });
  
  res.json({ categories });
}));

router.get('/:id', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const category = await prisma.category.findUnique({
    where: { id },
    include: { department: true, slaPolicies: { where: { isActive: true } } },
  });
  
  if (!category) throw new AppError(404, 'Category not found');
  
  res.json({ category });
}));

router.post('/', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = categorySchema.parse(req.body);
  
  const category = await prisma.category.create({ data });
  
  res.status(201).json({ category });
}));

router.patch('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = categorySchema.partial().parse(req.body);
  
  const category = await prisma.category.update({ where: { id }, data });
  
  res.json({ category });
}));

router.delete('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  await prisma.category.update({ where: { id }, data: { isActive: false } });
  
  res.json({ message: 'Category deactivated' });
}));

router.get('/:id/sla', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const policies = await prisma.slaPolicy.findMany({
    where: { categoryId: id, isActive: true },
    orderBy: { priority: 'asc' },
  });
  
  res.json({ policies });
}));

router.post('/:id/sla', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = slaPolicySchema.parse({ ...req.body, categoryId: id });
  
  const policy = await prisma.slaPolicy.upsert({
    where: { categoryId_priority: { categoryId: id, priority: data.priority } },
    update: data,
    create: data,
  });
  
  res.json({ policy });
}));

router.delete('/:id/sla/:priority', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id, priority } = z.object({ id: z.string().uuid(), priority: z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']) }).parse(req.params);
  
  await prisma.slaPolicy.update({
    where: { categoryId_priority: { categoryId: id, priority } },
    data: { isActive: false },
  });
  
  res.json({ message: 'SLA policy deactivated' });
}));

export default router;


