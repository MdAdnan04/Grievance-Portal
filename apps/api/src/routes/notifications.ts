import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import prisma from '../lib/prisma';

const router = Router();

router.get('/', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page = 1, limit = 20, unreadOnly } = z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(100).default(20),
    unreadOnly: z.coerce.boolean().default(false),
  }).parse(req.query);
  
  const where: any = { userId: req.user!.userId };
  if (unreadOnly) where.readAt = null;
  
  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      include: { ticket: { select: { id: true, ticketNumber: true, title: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.user!.userId, readAt: null } }),
  ]);
  
  res.json({ notifications, total, unreadCount, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.patch('/:id/read', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const notification = await prisma.notification.findUnique({ where: { id } });
  if (!notification) throw new AppError(404, 'Notification not found');
  if (notification.userId !== req.user!.userId) throw new AppError(403, 'Access denied');
  
  await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  
  res.json({ message: 'Marked as read' });
}));

router.patch('/read-all', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  
  res.json({ message: 'All notifications marked as read' });
}));

router.delete('/:id', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const notification = await prisma.notification.findUnique({ where: { id } });
  if (!notification) throw new AppError(404, 'Notification not found');
  if (notification.userId !== req.user!.userId) throw new AppError(403, 'Access denied');
  
  await prisma.notification.delete({ where: { id } });
  
  res.json({ message: 'Notification deleted' });
}));

export default router;


