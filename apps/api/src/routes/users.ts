import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import { userSchema } from '../utils/validators';
import prisma from '../lib/prisma';
import { addJob } from '../lib/queues';

const router = Router();

router.get('/', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page = 1, limit = 20, role, isActive, search } = z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(100).default(20),
    role: z.string().optional(),
    isActive: z.coerce.boolean().optional(),
    search: z.string().optional(),
  }).parse(req.query);
  
  const where: any = {};
  if (role) where.role = role;
  if (isActive !== undefined) where.isActive = isActive;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search } },
      { email: { contains: search, mode: 'insensitive' } },
    ];
  }
  
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true, lastLoginAt: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);
  
  res.json({ users, total, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.get('/field-crews', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { departmentId } = req.query;
  
  const where: any = { role: 'FIELD_CREW', isActive: true };
  if (departmentId) where.departmentId = departmentId;
  
  const crews = await prisma.user.findMany({
    where,
    select: { id: true, name: true, phone: true, avatarUrl: true, departmentId: true },
    orderBy: { name: 'asc' },
  });
  
  res.json({ crews });
}));

router.get('/:id', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  if (userRole === 'CITIZEN' && userId !== id) {
    throw new AppError(403, 'Access denied');
  }
  
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true, lastLoginAt: true },
  });
  
  if (!user) throw new AppError(404, 'User not found');
  
  res.json({ user });
}));

router.patch('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = userSchema.partial().parse(req.body);
  
  const user = await prisma.user.update({
    where: { id },
    data,
    select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true },
  });
  
  res.json({ user });
}));

router.delete('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  await prisma.user.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
  
  res.json({ message: 'User deactivated' });
}));

export default router;


