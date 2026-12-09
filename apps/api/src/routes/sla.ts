import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import prisma from '../lib/prisma';
import { checkSlaBreaches, scheduleSlaCheck, pauseSlaClock, resumeSlaClock } from '../services/sla';

const router = Router();

router.get('/breaches', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page = 1, limit = 20, tier, acknowledged } = z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(100).default(20),
    tier: z.enum(['L1', 'L2', 'L3']).optional(),
    acknowledged: z.coerce.boolean().optional(),
  }).parse(req.query);
  
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  let departmentId: string | undefined;
  if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
    departmentId = user?.departmentId ?? undefined;
  }
  
  const where: any = {};
  if (departmentId) where.ticket = { departmentId };
  if (tier) where.tier = tier;
  if (acknowledged !== undefined) where.acknowledgedAt = acknowledged ? { not: null } : null;
  
  const [breaches, total] = await Promise.all([
    prisma.slaBreach.findMany({
      where,
      include: {
        ticket: { select: { id: true, ticketNumber: true, title: true, status: true, department: { select: { name: true } } } },
        acknowledgedBy: { select: { id: true, name: true } },
      },
      orderBy: { breachedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.slaBreach.count({ where }),
  ]);
  
  res.json({ breaches, total, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.patch('/breaches/:id/acknowledge', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const breach = await prisma.slaBreach.update({
    where: { id },
    data: { acknowledgedAt: new Date(), acknowledgedById: req.user!.userId },
    include: { ticket: true },
  });
  
  res.json({ breach });
}));

router.post('/check', authenticate, authorize('ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  await checkSlaBreaches();
  res.json({ message: 'SLA breach check completed' });
}));

router.post('/tickets/:id/pause', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  await pauseSlaClock(id);
  res.json({ message: 'SLA clock paused' });
}));

router.post('/tickets/:id/resume', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  await resumeSlaClock(id);
  res.json({ message: 'SLA clock resumed' });
}));

router.get('/tickets/:id', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    select: { id: true, ticketNumber: true, slaDueAt: true, slaPausedAt: true, slaBreachLevel: true, status: true },
  });
  
  if (!ticket) throw new AppError(404, 'Ticket not found');
  
  const breaches = await prisma.slaBreach.findMany({
    where: { ticketId: id },
    orderBy: { breachedAt: 'desc' },
  });
  
  res.json({ ticket, breaches });
}));

export default router;


