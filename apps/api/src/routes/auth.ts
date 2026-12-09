import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, generateAccessToken, generateRefreshToken } from '../middleware/auth';
import { phoneSchema, otpSchema, userSchema } from '../utils/validators';
import prisma from '../lib/prisma';
import { addJob } from '../lib/queues';
import { sendSMS, createInAppNotification } from '../services/notifications';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

const generateOtp = () => Math.floor(100000 + Math.random() * 900000).toString();

router.post('/send-otp', asyncHandler(async (req: Request, res: Response) => {
  const { phone, purpose } = z.object({ phone: phoneSchema, purpose: z.enum(['login', 'register', 'verify']).default('login') }).parse(req.body);
  
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  
  await prisma.otpCode.create({
    data: { phone, code, purpose, expiresAt },
  });
  
  await sendSMS(phone, `Your civic portal verification code is: ${code}. Valid for 10 minutes.`);
  
  res.json({ message: 'OTP sent successfully' });
}));

router.post('/verify-otp', asyncHandler(async (req: Request, res: Response) => {
  const { phone, code, purpose } = otpSchema.parse(req.body);
  
  const otp = await prisma.otpCode.findFirst({
    where: { phone, code, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  
  if (!otp) {
    throw new AppError(400, 'Invalid or expired OTP', 'INVALID_OTP');
  }
  
  await prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  
  let user = await prisma.user.findUnique({ where: { phone } });
  
  if (!user) {
    user = await prisma.user.create({
      data: { phone, name: `User ${phone.slice(-4)}`, phoneVerifiedAt: new Date() },
    });
    
    await createInAppNotification(user.id, 'WELCOME', 'Welcome to Civic Portal', 'Your account has been created. Start reporting issues in your community!', undefined, ['IN_APP', 'PUSH']);
  } else {
    await prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date(), lastLoginAt: new Date() } });
  }
  
  const payload = { userId: user.id, phone: user.phone, role: user.role };
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);
  
  res.json({
    user: { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl },
    accessToken,
    refreshToken,
  });
}));

router.post('/refresh', asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = z.object({ refreshToken: z.string() }).parse(req.body);
  
  const payload = jwt.verify(refreshToken, process.env.JWT_SECRET!) as any;
  if (payload.type !== 'refresh') throw new AppError(401, 'Invalid token type');
  
  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || !user.isActive) throw new AppError(401, 'User not found or inactive');
  
  const newPayload = { userId: user.id, phone: user.phone, role: user.role };
  const accessToken = generateAccessToken(newPayload);
  const newRefreshToken = generateRefreshToken(newPayload);
  
  res.json({ accessToken, refreshToken: newRefreshToken });
}));

router.get('/me', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, createdAt: true },
  });
  
  res.json({ user });
}));

router.put('/me', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = userSchema.partial().parse(req.body);
  
  const user = await prisma.user.update({
    where: { id: req.user!.userId },
    data,
    select: { id: true, phone: true, email: true, name: true, role: true, avatarUrl: true },
  });
  
  res.json({ user });
}));

router.post('/push-subscription', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = z.object({ endpoint: z.string().url(), p256dhKey: z.string(), authKey: z.string(), userAgent: z.string().optional() }).parse(req.body);
  
  await prisma.pushSubscription.upsert({
    where: { userId_endpoint: { userId: req.user!.userId, endpoint: data.endpoint } },
    update: { p256dhKey: data.p256dhKey, authKey: data.authKey, userAgent: data.userAgent },
    create: { userId: req.user!.userId, ...data },
  });
  
  res.json({ message: 'Push subscription saved' });
}));

router.delete('/push-subscription', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { endpoint } = z.object({ endpoint: z.string().url() }).parse(req.body);
  
  await prisma.pushSubscription.deleteMany({
    where: { userId: req.user!.userId, endpoint },
  });
  
  res.json({ message: 'Push subscription removed' });
}));

import jwt from 'jsonwebtoken';

export default router;


