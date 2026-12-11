import { z } from 'zod';

export const phoneSchema = z.string().regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format');

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().positive().optional(),
});

export const createTicketSchema = z.object({
  title: z.string().min(5).max(500),
  description: z.string().max(5000).optional(),
  location: coordinatesSchema,
  address: z.string().max(500).optional(),
  mediaIds: z.array(z.string().uuid()).optional(),
});

export const updateTicketSchema = z.object({
  title: z.string().min(5).max(500).optional(),
  description: z.string().max(5000).optional(),
  status: z.enum([
    'SUBMITTED', 'ROUTED', 'TRIAGE_QUEUE', 'ASSIGNED', 'IN_PROGRESS',
    'PENDING_FIELD_PROOF', 'PENDING_CITIZEN_VERIFICATION', 'DISPUTED', 'CLOSED', 'CANCELLED'
  ]).optional(),
  priority: z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']).optional(),
  departmentId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  assignedCrewId: z.string().uuid().optional(),
  assignedSupervisorId: z.string().uuid().optional(),
  cancellationReason: z.string().max(1000).optional(),
});

export const ticketQuerySchema = z.object({
  page: z.coerce.number().positive().default(1),
  limit: z.coerce.number().positive().max(100).default(20),
  status: z.string().optional(),
  priority: z.string().optional(),
  departmentId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  assignedCrewId: z.string().uuid().optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().positive().max(50000).optional(),
  search: z.string().optional(),
});

export const citizenVerificationSchema = z.object({
  vote: z.enum(['approve', 'dispute']),
  closureCode: z.string().regex(/^\d{4}$/, 'Closure code must be 4 digits').optional(),
  reason: z.string().max(2000).optional(),
  disputeMediaId: z.string().uuid().optional(),
});

export const adminCloseSchema = z.object({
  overrideCode: z.string().regex(/^\d{4}$/, 'Override code must be 4 digits'),
  reason: z.string().max(1000).optional(),
});

export const fieldProofSchema = z.object({
  ticketId: z.string().uuid(),
  mediaId: z.string().uuid(),
  location: coordinatesSchema,
  capturedAt: z.string().datetime(),
  deviceInfo: z.record(z.any()).optional(),
  offlineQueueId: z.string().optional(),
});

export const userSchema = z.object({
  phone: phoneSchema,
  email: z.string().email().optional(),
  name: z.string().min(2).max(255),
  role: z.enum(['CITIZEN', 'FIELD_CREW', 'DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN']).optional(),
});

export const otpSchema = z.object({
  phone: phoneSchema,
  code: z.string().length(6),
  purpose: z.enum(['login', 'register', 'verify']).default('login'),
});

export const registerSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  phone: phoneSchema,
  email: z.string().email('Invalid email address'),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD')
    .refine((val) => {
      const dob = new Date(val);
      return !Number.isNaN(dob.getTime()) && dob < new Date();
    }, 'Date of birth must be in the past'),
  location: z.string().min(3, 'Location/address is required').max(255),
  state: z.string().min(2, 'State is required').max(100),
  district: z.string().min(2, 'District is required').max(100),
  city: z.string().min(2, 'City is required').max(100),
  pinCode: z.string().regex(/^\d{6}$/, 'PIN code must be 6 digits'),
  captchaId: z.string().uuid('Invalid CAPTCHA ID'),
  captchaAnswer: z.string().min(4, 'CAPTCHA answer is required').max(10),
});

export const completeProfileSchema = registerSchema.omit({ phone: true });

export const departmentSchema = z.object({
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(255),
  description: z.string().optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: phoneSchema.optional(),
  wardPolygon: z.any().optional(),
  zonePolygon: z.any().optional(),
  assetPolygons: z.array(z.any()).default([]),
  slaConfig: z.record(z.number()).default({}),
});

export const categorySchema = z.object({
  departmentId: z.string().uuid(),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(255),
  description: z.string().optional(),
  icon: z.string().optional(),
  slaHours: z.record(z.number()).default({}),
  requiresFieldProof: z.boolean().default(true),
});

export const slaPolicySchema = z.object({
  categoryId: z.string().uuid(),
  priority: z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']),
  responseHours: z.number().positive(),
  resolutionHours: z.number().positive(),
  l1EscalationHours: z.number().positive().optional(),
  l2EscalationHours: z.number().positive().optional(),
  l3EscalationHours: z.number().positive().optional(),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  p256dhKey: z.string(),
  authKey: z.string(),
  userAgent: z.string().optional(),
});

export const notificationSchema = z.object({
  userId: z.string().uuid(),
  ticketId: z.string().uuid().optional(),
  type: z.string(),
  title: z.string().max(255),
  body: z.string().optional(),
  channels: z.array(z.enum(['SMS', 'WHATSAPP', 'EMAIL', 'PUSH', 'IN_APP'])).default(['IN_APP']),
  payload: z.record(z.any()).default({}),
});

