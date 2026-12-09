"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationSchema = exports.pushSubscriptionSchema = exports.slaPolicySchema = exports.categorySchema = exports.departmentSchema = exports.otpSchema = exports.userSchema = exports.fieldProofSchema = exports.citizenVerificationSchema = exports.ticketQuerySchema = exports.updateTicketSchema = exports.createTicketSchema = exports.coordinatesSchema = exports.phoneSchema = void 0;
const zod_1 = require("zod");
exports.phoneSchema = zod_1.z.string().regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format');
exports.coordinatesSchema = zod_1.z.object({
    latitude: zod_1.z.number().min(-90).max(90),
    longitude: zod_1.z.number().min(-180).max(180),
    accuracy: zod_1.z.number().positive().optional(),
});
exports.createTicketSchema = zod_1.z.object({
    title: zod_1.z.string().min(5).max(500),
    description: zod_1.z.string().max(5000).optional(),
    location: exports.coordinatesSchema,
    address: zod_1.z.string().max(500).optional(),
    mediaIds: zod_1.z.array(zod_1.z.string().uuid()).optional(),
});
exports.updateTicketSchema = zod_1.z.object({
    title: zod_1.z.string().min(5).max(500).optional(),
    description: zod_1.z.string().max(5000).optional(),
    status: zod_1.z.enum([
        'SUBMITTED', 'ROUTED', 'TRIAGE_QUEUE', 'ASSIGNED', 'IN_PROGRESS',
        'PENDING_FIELD_PROOF', 'PENDING_CITIZEN_VERIFICATION', 'DISPUTED', 'CLOSED', 'CANCELLED'
    ]).optional(),
    priority: zod_1.z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']).optional(),
    departmentId: zod_1.z.string().uuid().optional(),
    categoryId: zod_1.z.string().uuid().optional(),
    assignedCrewId: zod_1.z.string().uuid().optional(),
    assignedSupervisorId: zod_1.z.string().uuid().optional(),
    cancellationReason: zod_1.z.string().max(1000).optional(),
});
exports.ticketQuerySchema = zod_1.z.object({
    page: zod_1.z.coerce.number().positive().default(1),
    limit: zod_1.z.coerce.number().positive().max(100).default(20),
    status: zod_1.z.string().optional(),
    priority: zod_1.z.string().optional(),
    departmentId: zod_1.z.string().uuid().optional(),
    categoryId: zod_1.z.string().uuid().optional(),
    assignedCrewId: zod_1.z.string().uuid().optional(),
    fromDate: zod_1.z.string().datetime().optional(),
    toDate: zod_1.z.string().datetime().optional(),
    latitude: zod_1.z.coerce.number().min(-90).max(90).optional(),
    longitude: zod_1.z.coerce.number().min(-180).max(180).optional(),
    radius: zod_1.z.coerce.number().positive().max(50000).optional(),
    search: zod_1.z.string().optional(),
});
exports.citizenVerificationSchema = zod_1.z.object({
    vote: zod_1.z.enum(['approve', 'dispute']),
    reason: zod_1.z.string().max(2000).optional(),
    disputeMediaId: zod_1.z.string().uuid().optional(),
});
exports.fieldProofSchema = zod_1.z.object({
    ticketId: zod_1.z.string().uuid(),
    mediaId: zod_1.z.string().uuid(),
    location: exports.coordinatesSchema,
    capturedAt: zod_1.z.string().datetime(),
    deviceInfo: zod_1.z.record(zod_1.z.any()).optional(),
    offlineQueueId: zod_1.z.string().optional(),
});
exports.userSchema = zod_1.z.object({
    phone: exports.phoneSchema,
    email: zod_1.z.string().email().optional(),
    name: zod_1.z.string().min(2).max(255),
    role: zod_1.z.enum(['CITIZEN', 'FIELD_CREW', 'DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN']).optional(),
});
exports.otpSchema = zod_1.z.object({
    phone: exports.phoneSchema,
    code: zod_1.z.string().length(6),
    purpose: zod_1.z.enum(['login', 'register', 'verify']).default('login'),
});
exports.departmentSchema = zod_1.z.object({
    slug: zod_1.z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
    name: zod_1.z.string().min(2).max(255),
    description: zod_1.z.string().optional(),
    contactEmail: zod_1.z.string().email().optional(),
    contactPhone: exports.phoneSchema.optional(),
    wardPolygon: zod_1.z.any().optional(),
    zonePolygon: zod_1.z.any().optional(),
    assetPolygons: zod_1.z.array(zod_1.z.any()).default([]),
    slaConfig: zod_1.z.record(zod_1.z.number()).default({}),
});
exports.categorySchema = zod_1.z.object({
    departmentId: zod_1.z.string().uuid(),
    slug: zod_1.z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
    name: zod_1.z.string().min(2).max(255),
    description: zod_1.z.string().optional(),
    icon: zod_1.z.string().optional(),
    slaHours: zod_1.z.record(zod_1.z.number()).default({}),
    requiresFieldProof: zod_1.z.boolean().default(true),
});
exports.slaPolicySchema = zod_1.z.object({
    categoryId: zod_1.z.string().uuid(),
    priority: zod_1.z.enum(['LOW', 'STANDARD', 'HIGH', 'CRITICAL']),
    responseHours: zod_1.z.number().positive(),
    resolutionHours: zod_1.z.number().positive(),
    l1EscalationHours: zod_1.z.number().positive().optional(),
    l2EscalationHours: zod_1.z.number().positive().optional(),
    l3EscalationHours: zod_1.z.number().positive().optional(),
});
exports.pushSubscriptionSchema = zod_1.z.object({
    endpoint: zod_1.z.string().url(),
    p256dhKey: zod_1.z.string(),
    authKey: zod_1.z.string(),
    userAgent: zod_1.z.string().optional(),
});
exports.notificationSchema = zod_1.z.object({
    userId: zod_1.z.string().uuid(),
    ticketId: zod_1.z.string().uuid().optional(),
    type: zod_1.z.string(),
    title: zod_1.z.string().max(255),
    body: zod_1.z.string().optional(),
    channels: zod_1.z.array(zod_1.z.enum(['SMS', 'WHATSAPP', 'EMAIL', 'PUSH', 'IN_APP'])).default(['IN_APP']),
    payload: zod_1.z.record(zod_1.z.any()).default({}),
});
//# sourceMappingURL=validators.js.map