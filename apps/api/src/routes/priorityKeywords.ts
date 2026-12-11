import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { AuthenticatedRequest, authorize } from '../middleware/auth';
import prisma from '../lib/prisma';

const router = Router();

const createKeywordSchema = z.object({
  keyword: z.string().min(2).max(120).transform((s) => s.trim().toLowerCase()),
  priority: z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']).default('CRITICAL'),
});

router.get('/', authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
  const keywords = await prisma.priorityKeyword.findMany({
    orderBy: [{ priority: 'desc' }, { keyword: 'asc' }],
  });
  res.json({ keywords });
}));

router.post('/', authorize('DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = createKeywordSchema.parse(req.body);
  const existing = await prisma.priorityKeyword.findUnique({ where: { keyword: data.keyword } });
  if (existing) throw new AppError(409, 'Keyword already exists', 'KEYWORD_EXISTS');

  const created = await prisma.priorityKeyword.create({ data });
  res.status(201).json({ keyword: created });
}));

router.delete('/:id', authorize('DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  await prisma.priorityKeyword.delete({ where: { id } });
  res.json({ deleted: true });
}));

export default router;
