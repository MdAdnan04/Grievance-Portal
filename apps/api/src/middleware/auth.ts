import jwt from 'jsonwebtoken';
import { getEnv } from '../config';
import prisma from '../lib/prisma';
import { Request, Response, NextFunction } from 'express';

const env = getEnv();

export interface JwtPayload {
  userId: string;
  phone: string;
  role: string;
  type: 'access' | 'refresh';
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
  userRecord?: any;
}

export function generateAccessToken(payload: Omit<JwtPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'access' }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as any,
  });
}

export function generateRefreshToken(payload: Omit<JwtPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'refresh' }, env.JWT_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as any,
  });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  
  const token = authHeader.substring(7);
  const payload = verifyToken(token);
  
  if (!payload || payload.type !== 'access') {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }
  
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, phone: true, email: true, name: true, role: true, isActive: true },
  });
  
  if (!user || !user.isActive) {
    res.status(401).json({ error: 'User not found or inactive' });
    return;
  }
  
  req.user = payload;
  req.userRecord = user;
  next();
}

export function authorize(...roles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    
    next();
  };
}

export function authorizeResource(ownerField: string = 'createdById') {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    
    if (['ADMIN', 'CITY_AUDITOR'].includes(req.user.role)) {
      next();
      return;
    }
    
    const resourceId = req.params.id || req.params.ticketId;
    if (!resourceId) {
      res.status(400).json({ error: 'Resource ID required' });
      return;
    }
    
    next();
  };
}

export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  
  const token = authHeader.substring(7);
  const payload = verifyToken(token);
  
  if (payload && payload.type === 'access') {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, phone: true, email: true, name: true, role: true, isActive: true },
    });
    
    if (user && user.isActive) {
      req.user = payload;
      req.userRecord = user;
    }
  }
  
  next();
};

