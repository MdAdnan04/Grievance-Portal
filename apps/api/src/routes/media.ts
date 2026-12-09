import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import prisma from '../lib/prisma';
import { getMediaDownloadUrl, getMediaThumbnailUrl, getPresignedMediaUploadUrl, processMediaUpload } from '../services/media';

const router = Router();

router.get('/:id/download', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const media = await prisma.media.findUnique({ where: { id } });
  if (!media) throw new AppError(404, 'Media not found');
  
  const url = await getMediaDownloadUrl(id);
  if (!url) throw new AppError(404, 'Media file not found');
  
  res.redirect(url);
}));

router.get('/:id/thumbnail', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const media = await prisma.media.findUnique({ where: { id } });
  if (!media) throw new AppError(404, 'Media not found');
  
  const url = await getMediaThumbnailUrl(id);
  if (!url) throw new AppError(404, 'Thumbnail not found');
  
  res.redirect(url);
}));

router.post('/presigned-url', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { fileName, mimeType, type } = z.object({
    fileName: z.string(),
    mimeType: z.string(),
    type: z.enum(['media', 'thumbnail']).default('media'),
  }).parse(req.body);
  
  const result = await getPresignedMediaUploadUrl(fileName, mimeType, req.user!.userId, type);
  
  res.json(result);
}));

router.post('/confirm-upload', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { s3Key, bucket, fileName, mimeType, fileSize, ticketId, isFieldProof, isLiveCapture } = z.object({
    s3Key: z.string(),
    bucket: z.string(),
    fileName: z.string(),
    mimeType: z.string(),
    fileSize: z.number().positive(),
    ticketId: z.string().uuid().optional(),
    isFieldProof: z.boolean().default(false),
    isLiveCapture: z.boolean().default(false),
  }).parse(req.body);
  
  const ticket = ticketId ? await prisma.ticket.findUnique({ where: { id: ticketId } }) : null;
  if (ticketId && !ticket) throw new AppError(404, 'Ticket not found');
  
  const { v4: uuidv4 } = await import('uuid');
  const mediaId = uuidv4();
  const type = getMediaType(mimeType);
  
  await prisma.media.create({
    data: {
      id: mediaId,
      ticketId: (ticket?.id ?? undefined) as string,
      uploadedById: req.user!.userId,
      type: type.toUpperCase() as any,
      mimeType,
      fileSize: BigInt(fileSize),
      s3Key,
      s3Bucket: bucket,
      isLiveCapture,
      isFieldProof,
    },
  });
  
  res.json({ mediaId });
}));

function getMediaType(mimeType: string): 'image' | 'video' | 'audio' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'audio';
}

export default router;


