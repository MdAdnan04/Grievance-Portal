import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import prisma from '../lib/prisma';
import { getDepartmentScore, updateDepartmentScores } from '../services/sla';

const router = Router();

router.get('/overview', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  let departmentId: string | undefined;
  if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
    departmentId = user?.departmentId ?? undefined;
  }
  
  const where = departmentId ? { departmentId } : {};
  
  const [
    totalTickets,
    openTickets,
    triageQueue,
    assignedToMe,
    pendingVerification,
    slaBreaches,
    closedToday,
    avgResolutionHours,
  ] = await Promise.all([
    prisma.ticket.count({ where: { ...where, canonicalTicketId: null } }),
    prisma.ticket.count({ where: { ...where, canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
    prisma.ticket.count({ where: { ...where, status: 'TRIAGE_QUEUE' } }),
    prisma.ticket.count({ where: { ...where, assignedCrewId: userId, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
    prisma.ticket.count({ where: { ...where, status: 'PENDING_CITIZEN_VERIFICATION' } }),
    prisma.ticket.count({ where: { ...where, slaDueAt: { lt: new Date() }, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
    prisma.ticket.count({ where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(new Date().setHours(0,0,0,0)) } } }),
    prisma.ticket.aggregate({
      where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      _avg: {},
    }),
  ]);
  
  let avgResolution = 0;
  if (avgResolutionHours._avg) {
    const closedTickets = await prisma.ticket.findMany({
      where: { ...where, status: 'CLOSED', closedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      select: { createdAt: true, closedAt: true },
    });
    if (closedTickets.length > 0) {
      avgResolution = closedTickets.reduce((sum, t) => sum + (t.closedAt!.getTime() - t.createdAt.getTime()) / (1000 * 60 * 60), 0) / closedTickets.length;
    }
  }
  
  const ticketsByStatus = await prisma.ticket.groupBy({
    by: ['status'],
    where: { ...where, canonicalTicketId: null },
    _count: true,
  });
  
  const ticketsByPriority = await prisma.ticket.groupBy({
    by: ['priority'],
    where: { ...where, canonicalTicketId: null },
    _count: true,
  });
  
  const ticketsByCategory = await prisma.ticket.groupBy({
    by: ['categoryId'],
    where: { ...where, canonicalTicketId: null },
    _count: true,
  });
  
  const categories = await prisma.category.findMany({
    where: { id: { in: ticketsByCategory.map(t => t.categoryId).filter(Boolean) as string[] } },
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

router.get('/map', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  let departmentId: string | undefined;
  if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
    departmentId = user?.departmentId ?? undefined;
  }
  
  const { status, bounds } = z.object({
    status: z.string().optional(),
    bounds: z.string().optional(),
  }).parse(req.query);
  
  const where: any = { canonicalTicketId: null };
  if (departmentId) where.departmentId = departmentId;
  if (status) where.status = status;
  
  const tickets = await prisma.ticket.findMany({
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
    } as any,
    take: 500,
  });
  
  const geoJson = {
    type: 'FeatureCollection',
    features: tickets.map((t: any) => ({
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

router.get('/heatmap', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  let departmentId: string | undefined;
  if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
    departmentId = user?.departmentId ?? undefined;
  }
  
  const { categoryId, days = 30 } = z.object({
    categoryId: z.string().uuid().optional(),
    days: z.coerce.number().positive().max(365).default(30),
  }).parse(req.query);
  
  const where: any = {
    canonicalTicketId: null,
    createdAt: { gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) },
  };
  if (departmentId) where.departmentId = departmentId;
  if (categoryId) where.categoryId = categoryId;
  
  const tickets = await prisma.ticket.findMany({
    where,
    select: { location: true, priority: true, reportCount: true } as any,
  });
  
  const heatPoints = tickets.map((t: any) => ({
    lat: t.location.coordinates[1],
    lng: t.location.coordinates[0],
    weight: (t.priority === 'CRITICAL' ? 4 : t.priority === 'HIGH' ? 3 : t.priority === 'STANDARD' ? 2 : 1) * (1 + t.reportCount * 0.5),
  }));
  
  res.json({ points: heatPoints, count: tickets.length });
}));

router.get('/department-scorecard', authenticate, authorize('DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { departmentId, periodStart, periodEnd } = z.object({
    departmentId: z.string().uuid().optional(),
    periodStart: z.string().datetime().optional(),
    periodEnd: z.string().datetime().optional(),
  }).parse(req.query);
  
  const where: any = {};
  if (departmentId) where.departmentId = departmentId;
  
  const departments = await prisma.department.findMany({ where: { ...where, isActive: true } });
  
  const start = periodStart ? new Date(periodStart) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const end = periodEnd ? new Date(periodEnd) : new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
  
  const scorecards = await Promise.all(
    departments.map(async (dept) => {
      const score = await getDepartmentScore(dept.id, start, end);
      return { department: dept, score, period: { start, end } };
    })
  );
  
  res.json({ scorecards });
}));

router.get('/repeat-failures', authenticate, authorize('CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page = 1, limit = 20, confirmed } = z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(100).default(20),
    confirmed: z.coerce.boolean().optional(),
  }).parse(req.query);
  
  const where: any = {};
  if (confirmed !== undefined) where.isConfirmed = confirmed;
  
  const [repeatFailures, total] = await Promise.all([
    prisma.repeatFailure.findMany({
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
    prisma.repeatFailure.count({ where }),
  ]);
  
  res.json({ repeatFailures, total, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.patch('/repeat-failures/:id/confirm', authenticate, authorize('CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const { penaltyPoints } = z.object({ penaltyPoints: z.number().int().min(0).max(100).default(10) }).parse(req.body);
  
  const repeatFailure = await prisma.repeatFailure.update({
    where: { id },
    data: { isConfirmed: true, confirmedAt: new Date(), penaltyPoints },
  });
  
  if (repeatFailure.responsibleDepartmentId) {
    const deptScores = await prisma.departmentScore.findMany({
      where: { departmentId: repeatFailure.responsibleDepartmentId },
      orderBy: { periodStart: 'desc' },
      take: 1,
    });
    if (deptScores[0]) {
      await prisma.departmentScore.update({
        where: { id: deptScores[0].id },
        data: { repeatFailurePenalty: { increment: penaltyPoints } },
      });
    }
  }
  
  res.json({ repeatFailure });
}));

router.get('/audit-logs', authenticate, authorize('CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { page = 1, limit = 50, userId, resourceType, action, fromDate, toDate } = z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(200).default(50),
    userId: z.string().uuid().optional(),
    resourceType: z.string().optional(),
    action: z.string().optional(),
    fromDate: z.string().datetime().optional(),
    toDate: z.string().datetime().optional(),
  }).parse(req.query);
  
  const where: any = {};
  if (userId) where.userId = userId;
  if (resourceType) where.resourceType = resourceType;
  if (action) where.action = action;
  if (fromDate || toDate) {
    where.createdAt = {};
    if (fromDate) where.createdAt.gte = new Date(fromDate);
    if (toDate) where.createdAt.lte = new Date(toDate);
  }
  
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);
  
  res.json({ logs, total, page, limit, totalPages: Math.ceil(total / limit) });
}));

export default router;


