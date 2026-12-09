import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import { departmentSchema } from '../utils/validators';
import prisma from '../lib/prisma';

const router = Router();

router.get('/', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const departments = await prisma.department.findMany({
    where: { isActive: true },
    include: {
      categories: { where: { isActive: true }, select: { id: true, slug: true, name: true, icon: true } },
      _count: { select: { tickets: { where: { canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } } } },
    },
    orderBy: { name: 'asc' },
  });
  
  res.json({ departments });
}));

router.get('/:id', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const department = await prisma.department.findUnique({
    where: { id },
    include: {
      categories: { where: { isActive: true } },
      slaPolicies: { where: { isActive: true } },
      users: { where: { isActive: true, role: { in: ['FIELD_CREW', 'DEPT_SUPERVISOR', 'DEPT_HEAD'] } }, select: { id: true, name: true, role: true, phone: true } },
    },
  });
  
  if (!department) throw new AppError(404, 'Department not found');
  
  res.json({ department });
}));

router.post('/', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = departmentSchema.parse(req.body);
  
  const department = await prisma.department.create({ data });
  
  res.status(201).json({ department });
}));

router.patch('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = departmentSchema.partial().parse(req.body);
  
  const department = await prisma.department.update({
    where: { id },
    data,
  });
  
  res.json({ department });
}));

router.delete('/:id', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  await prisma.department.update({ where: { id }, data: { isActive: false } });
  
  res.json({ message: 'Department deactivated' });
}));

export default router;


