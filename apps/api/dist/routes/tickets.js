"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const errorHandler_1 = require("../middleware/errorHandler");
const auth_1 = require("../middleware/auth");
const validators_1 = require("../utils/validators");
const prisma_1 = __importDefault(require("../lib/prisma"));
const queues_1 = require("../lib/queues");
const gemini_1 = require("../services/gemini");
const spatial_1 = require("../services/spatial");
const notifications_1 = require("../services/notifications");
const sla_1 = require("../services/sla");
const media_1 = require("../services/media");
const client_1 = require("@prisma/client");
const uuid_1 = require("uuid");
const media_2 = require("../services/media");
const router = (0, express_1.Router)();
router.post('/', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = validators_1.createTicketSchema.parse(req.body);
    const userId = req.user.userId;
    const embeddingResult = await (0, gemini_1.generateEmbedding)(data.title + ' ' + (data.description || ''));
    const nearbyTickets = await (0, spatial_1.findNearbyTickets)(data.location.latitude, data.location.longitude, embeddingResult.embedding);
    let canonicalTicketId = null;
    let isNewCanonical = true;
    if (nearbyTickets.length > 0) {
        canonicalTicketId = nearbyTickets[0].ticketId;
        isNewCanonical = false;
        await (0, spatial_1.mergeTickets)(canonicalTicketId, (0, uuid_1.v4)(), userId);
        await (0, queues_1.addJob)('ticketProcessing', 'process-merged-ticket', {
            canonicalTicketId,
            newReporterId: userId,
        });
    }
    const aiClassification = await (0, gemini_1.classifyTicket)(data.title, data.description || '');
    const department = await prisma_1.default.department.findUnique({ where: { slug: aiClassification.departmentSlug } });
    if (!department)
        throw new errorHandler_1.AppError(400, 'Department not found');
    const category = await prisma_1.default.category.findFirst({
        where: { departmentId: department.id, slug: aiClassification.categorySlug, isActive: true },
    });
    if (!category)
        throw new errorHandler_1.AppError(400, 'Category not found');
    const spatialDept = await (0, spatial_1.findDepartmentByLocation)(data.location.latitude, data.location.longitude);
    const finalDepartmentId = spatialDept?.departmentId || department.id;
    const finalCategoryId = category.id;
    const status = aiClassification.confidence >= 0.75 ? 'ROUTED' : 'TRIAGE_QUEUE';
    const slaDueAt = await (0, spatial_1.calculateSlaDueDate)(finalCategoryId, aiClassification.severity);
    const ticket = await prisma_1.default.ticket.create({
        data: {
            title: data.title,
            description: data.description,
            location: client_1.Prisma.sql `ST_SetSRID(ST_MakePoint(${data.location.longitude}, ${data.location.latitude}), 4326)::geography`,
            locationAccuracyMeters: data.location.accuracy,
            locationVerified: !!data.location.accuracy && data.location.accuracy <= 50,
            address: data.address,
            departmentId: finalDepartmentId,
            categoryId: finalCategoryId,
            severity: aiClassification.severity,
            priority: aiClassification.severity === 'Critical' ? 'CRITICAL' : aiClassification.severity === 'High' ? 'HIGH' : 'STANDARD',
            status,
            aiClassification: {
                departmentSlug: aiClassification.departmentSlug,
                categorySlug: aiClassification.categorySlug,
                severity: aiClassification.severity,
                confidence: aiClassification.confidence,
                reasoning: aiClassification.reasoning,
            },
            aiConfidence: aiClassification.confidence,
            embeddings: embeddingResult.embedding,
            slaDueAt,
            createdById: userId,
        },
        include: {
            department: true,
            category: true,
            createdBy: { select: { id: true, name: true, phone: true } },
        },
    });
    await prisma_1.default.ticketReporter.create({
        data: { ticketId: ticket.id, userId, isOriginalReporter: true },
    });
    if (data.mediaIds && data.mediaIds.length > 0) {
        await prisma_1.default.media.updateMany({
            where: { id: { in: data.mediaIds } },
            data: { ticketId: ticket.id },
        });
    }
    await (0, queues_1.addJob)('aiClassification', 'enhance-classification', { ticketId: ticket.id });
    await (0, sla_1.scheduleSlaCheck)(ticket.id);
    await (0, notifications_1.notifyTicketStakeholders)(ticket.id, 'TICKET_CREATED', 'New Ticket Submitted', `Your ticket ${ticket.ticketNumber} has been submitted.`, ['PUSH', 'IN_APP']);
    res.status(201).json({ ticket });
}));
router.get('/', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const query = validators_1.ticketQuerySchema.parse(req.query);
    const userId = req.user.userId;
    const userRole = req.user.role;
    const where = {};
    if (userRole === 'CITIZEN') {
        where.reporters = { some: { userId } };
    }
    else if (userRole === 'FIELD_CREW') {
        where.assignedCrewId = userId;
    }
    else if (userRole === 'DEPT_SUPERVISOR') {
        where.OR = [
            { assignedSupervisorId: userId },
            { department: { users: { some: { id: userId, role: 'DEPT_SUPERVISOR' } } } },
        ];
    }
    if (query.status)
        where.status = query.status;
    if (query.priority)
        where.priority = query.priority;
    if (query.departmentId)
        where.departmentId = query.departmentId;
    if (query.categoryId)
        where.categoryId = query.categoryId;
    if (query.assignedCrewId)
        where.assignedCrewId = query.assignedCrewId;
    if (query.fromDate || query.toDate) {
        where.createdAt = {};
        if (query.fromDate)
            where.createdAt.gte = new Date(query.fromDate);
        if (query.toDate)
            where.createdAt.lte = new Date(query.toDate);
    }
    if (query.latitude && query.longitude && query.radius) {
        where.location = {
        // Using raw query for spatial filtering
        };
    }
    const [tickets, total] = await Promise.all([
        prisma_1.default.ticket.findMany({
            where,
            include: {
                department: { select: { id: true, name: true, slug: true } },
                category: { select: { id: true, name: true, slug: true } },
                assignedCrew: { select: { id: true, name: true } },
                assignedSupervisor: { select: { id: true, name: true } },
                media: { where: { isFieldProof: false }, take: 1, orderBy: { createdAt: 'asc' } },
                reporters: { include: { user: { select: { id: true, name: true } } } },
                _count: { select: { reporters: true, verifications: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
        }),
        prisma_1.default.ticket.count({ where }),
    ]);
    res.json({ tickets, total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) });
}));
router.get('/nearby', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { latitude, longitude, radius = 1000 } = zod_1.z.object({
        latitude: zod_1.z.coerce.number().min(-90).max(90),
        longitude: zod_1.z.coerce.number().min(-180).max(180),
        radius: zod_1.z.coerce.number().positive().max(50000).default(1000),
    }).parse(req.query);
    const tickets = await prisma_1.default.$queryRaw `
    SELECT t.*, d.name as department_name, c.name as category_name,
           ST_Distance(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) as distance_meters
    FROM tickets t
    LEFT JOIN departments d ON d.id = t.department_id
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, ${radius})
      AND t.canonical_ticket_id IS NULL
      AND t.status NOT IN ('CLOSED', 'CANCELLED')
    ORDER BY distance_meters ASC
    LIMIT 50
  `;
    res.json({ tickets });
}));
router.get('/stats', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.userId;
    const userRole = req.user.role;
    let departmentId;
    if (userRole === 'DEPT_SUPERVISOR' || userRole === 'DEPT_HEAD') {
        const user = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { departmentId: true } });
        departmentId = user?.departmentId ?? undefined;
    }
    const where = departmentId ? { departmentId } : {};
    const [totalTickets, openTickets, triageQueue, pendingVerification, slaBreaches, byStatus, byPriority, byDepartment,] = await Promise.all([
        prisma_1.default.ticket.count({ where: { ...where, canonicalTicketId: null } }),
        prisma_1.default.ticket.count({ where: { ...where, canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
        prisma_1.default.ticket.count({ where: { ...where, status: 'TRIAGE_QUEUE' } }),
        prisma_1.default.ticket.count({ where: { ...where, status: 'PENDING_CITIZEN_VERIFICATION' } }),
        prisma_1.default.ticket.count({ where: { ...where, slaDueAt: { lt: new Date() }, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
        prisma_1.default.ticket.groupBy({ by: ['status'], where: { ...where, canonicalTicketId: null }, _count: true }),
        prisma_1.default.ticket.groupBy({ by: ['priority'], where: { ...where, canonicalTicketId: null }, _count: true }),
        prisma_1.default.ticket.groupBy({ by: ['departmentId'], where: { ...where, canonicalTicketId: null }, _count: true }),
    ]);
    res.json({
        totalTickets,
        openTickets,
        triageQueue,
        pendingVerification,
        slaBreaches,
        byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
        byPriority: byPriority.reduce((acc, p) => ({ ...acc, [p.priority]: p._count }), {}),
        byDepartment: byDepartment.reduce((acc, d) => ({ ...acc, [d.departmentId]: d._count }), {}),
    });
}));
router.get('/:id', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id },
        include: {
            department: true,
            category: true,
            assignedCrew: { select: { id: true, name: true, phone: true, avatarUrl: true } },
            assignedSupervisor: { select: { id: true, name: true, phone: true } },
            createdBy: { select: { id: true, name: true, phone: true } },
            media: { orderBy: { createdAt: 'asc' } },
            fieldProofs: { include: { media: true, crew: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' } },
            verifications: { include: { reporter: { select: { id: true, name: true } }, disputeMedia: true }, orderBy: { createdAt: 'desc' } },
            reporters: { include: { user: { select: { id: true, name: true, phone: true } } } },
            slaBreaches: { orderBy: { breachedAt: 'desc' } },
            repeatFailuresAsOriginal: { include: { newTicket: { select: { id: true, ticketNumber: true, title: true } } } },
            repeatFailuresAsNew: { include: { originalTicket: { select: { id: true, ticketNumber: true, title: true } } } },
        },
    });
    if (!ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    const userId = req.user.userId;
    const userRole = req.user.role;
    if (userRole === 'CITIZEN') {
        const isReporter = ticket.reporters.some(r => r.userId === userId);
        if (!isReporter)
            throw new errorHandler_1.AppError(403, 'Access denied');
    }
    res.json({ ticket });
}));
router.patch('/:id', auth_1.authenticate, (0, auth_1.authorize)('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.updateTicketSchema.parse(req.body);
    const ticket = await prisma_1.default.ticket.findUnique({ where: { id } });
    if (!ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    const oldStatus = ticket.status;
    const newStatus = data.status || ticket.status;
    if (oldStatus !== newStatus) {
        if (newStatus === 'PENDING_CITIZEN_VERIFICATION') {
            await (0, sla_1.pauseSlaClock)(id);
        }
        else if (String(oldStatus) === 'PENDING_CITIZEN_VERIFICATION' && newStatus !== 'PENDING_CITIZEN_VERIFICATION') {
            await (0, sla_1.resumeSlaClock)(id);
        }
    }
    if (data.assignedCrewId && !data.assignedSupervisorId) {
        const crew = await prisma_1.default.user.findUnique({ where: { id: data.assignedCrewId } });
        if (crew?.role !== 'FIELD_CREW')
            throw new errorHandler_1.AppError(400, 'Assigned user must be field crew');
    }
    const updated = await prisma_1.default.ticket.update({
        where: { id },
        data,
        include: { department: true, category: true, assignedCrew: true, assignedSupervisor: true },
    });
    if (oldStatus !== newStatus) {
        await (0, notifications_1.notifyTicketStakeholders)(id, 'STATUS_CHANGED', 'Ticket Status Updated', `Ticket ${updated.ticketNumber} status changed from ${oldStatus} to ${newStatus}.`);
    }
    res.json({ ticket: updated });
}));
router.post('/:id/verify', auth_1.authenticate, (0, auth_1.authorize)('CITIZEN'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.citizenVerificationSchema.parse(req.body);
    const userId = req.user.userId;
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id },
        include: { reporters: true, media: { where: { isFieldProof: false } }, fieldProofs: { include: { media: true } } },
    });
    if (!ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    if (ticket.status !== 'PENDING_CITIZEN_VERIFICATION')
        throw new errorHandler_1.AppError(400, 'Ticket not pending verification');
    if (!ticket.reporters.some(r => r.userId === userId))
        throw new errorHandler_1.AppError(403, 'Not a reporter on this ticket');
    const existingVerification = await prisma_1.default.citizenVerification.findFirst({
        where: { ticketId: id, reporterId: userId },
    });
    if (existingVerification)
        throw new errorHandler_1.AppError(400, 'Already voted on this ticket');
    await prisma_1.default.$transaction(async (tx) => {
        await tx.citizenVerification.create({
            data: { ticketId: id, reporterId: userId, vote: data.vote, reason: data.reason, disputeMediaId: data.disputeMediaId },
        });
        await tx.ticketReporter.update({
            where: { ticketId_userId: { ticketId: id, userId } },
            data: { verifiedAt: new Date(), verificationVote: data.vote },
        });
        if (data.vote === 'dispute') {
            await tx.ticket.update({
                where: { id },
                data: { status: 'DISPUTED', slaPausedAt: null },
            });
            await (0, queues_1.addJob)('repeatFailureDetection', 'check-repeat-failure', { ticketId: id, trigger: 'dispute' });
            await (0, sla_1.resumeSlaClock)(id);
            await (0, notifications_1.createInAppNotification)(userId, 'DISPUTE_FILED', 'Dispute Filed', `You have disputed ticket ${ticket.ticketNumber}. The issue has been reopened.`);
            await (0, notifications_1.notifyTicketStakeholders)(id, 'TICKET_DISPUTED', 'Ticket Disputed', `Ticket ${ticket.ticketNumber} has been disputed by a reporter.`);
        }
        else {
            const allReporters = ticket.reporters.filter(r => r.userId !== userId);
            const allApproved = allReporters.every(r => r.verificationVote === 'approve');
            const currentApprovals = ticket.reporters.filter(r => r.verificationVote === 'approve').length + 1;
            if (allReporters.length === 0 || (allApproved && currentApprovals === ticket.reporters.length)) {
                await tx.ticket.update({
                    where: { id },
                    data: { status: 'CLOSED', closedAt: new Date(), closedById: userId },
                });
                await (0, queues_1.addJob)('repeatFailureDetection', 'check-repeat-failure', { ticketId: id, trigger: 'closure' });
                await (0, notifications_1.notifyTicketStakeholders)(id, 'TICKET_CLOSED', 'Ticket Closed', `Ticket ${ticket.ticketNumber} has been closed after citizen verification.`);
            }
        }
    });
    res.json({ message: 'Verification recorded' });
}));
router.post('/:id/field-proof', auth_1.authenticate, (0, auth_1.authorize)('FIELD_CREW'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const data = validators_1.fieldProofSchema.parse(req.body);
    const crewId = req.user.userId;
    const ticket = await prisma_1.default.ticket.findUnique({ where: { id } });
    if (!ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    if (ticket.status !== 'PENDING_FIELD_PROOF' && ticket.status !== 'IN_PROGRESS')
        throw new errorHandler_1.AppError(400, 'Ticket not awaiting field proof');
    if (ticket.assignedCrewId !== crewId)
        throw new errorHandler_1.AppError(403, 'Not assigned to this ticket');
    const geofence = await (0, spatial_1.checkGeofence)(id, data.location.latitude, data.location.longitude);
    if (!geofence.withinGeofence)
        throw new errorHandler_1.AppError(400, `Location outside geofence (${Math.round(geofence.distanceMeters)}m from ticket)`);
    const media = await prisma_1.default.media.findUnique({ where: { id: data.mediaId } });
    if (!media || media.ticketId !== id)
        throw new errorHandler_1.AppError(400, 'Invalid media');
    if (!media.isLiveCapture)
        throw new errorHandler_1.AppError(400, 'Field proof must be live camera capture');
    const intakeMedia = await prisma_1.default.media.findFirst({ where: { ticketId: id, isFieldProof: false }, orderBy: { createdAt: 'asc' } });
    let verificationResult = 'INCONCLUSIVE';
    let verificationDetails = {};
    if (intakeMedia) {
        const intakeUrl = await (0, media_1.getMediaDownloadUrl)(intakeMedia.id);
        const proofUrl = await (0, media_1.getMediaDownloadUrl)(media.id);
        if (intakeUrl && proofUrl) {
            const intakeResponse = await fetch(intakeUrl);
            const proofResponse = await fetch(proofUrl);
            if (intakeResponse.ok && proofResponse.ok) {
                const intakeBuffer = await intakeResponse.arrayBuffer();
                const proofBuffer = await proofResponse.arrayBuffer();
                const intakeBase64 = Buffer.from(intakeBuffer).toString('base64');
                const proofBase64 = Buffer.from(proofBuffer).toString('base64');
                const result = await (0, gemini_1.verifyBeforeAfter)(intakeBase64, proofBase64, media.mimeType, ticket.description || ticket.title);
                verificationResult = result.result;
                verificationDetails = { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence };
            }
        }
    }
    const fieldProof = await prisma_1.default.fieldProof.create({
        data: {
            ticketId: id,
            crewId,
            mediaId: data.mediaId,
            gpsLocation: client_1.Prisma.sql `ST_SetSRID(ST_MakePoint(${data.location.longitude}, ${data.location.latitude}), 4326)::geography`,
            distanceFromTicketMeters: geofence.distanceMeters,
            withinGeofence: geofence.withinGeofence,
            capturedAt: new Date(data.capturedAt),
            deviceInfo: data.deviceInfo,
            offlineQueueId: data.offlineQueueId,
            syncedAt: new Date(),
            verificationResult,
            verificationDetails,
        },
    });
    await prisma_1.default.media.update({ where: { id: data.mediaId }, data: { isFieldProof: true, verificationResult, verificationDetails } });
    if (verificationResult === 'PASS') {
        await prisma_1.default.ticket.update({ where: { id }, data: { status: 'PENDING_CITIZEN_VERIFICATION' } });
        await (0, sla_1.pauseSlaClock)(id);
        await (0, notifications_1.notifyTicketStakeholders)(id, 'FIELD_PROOF_VERIFIED', 'Field Proof Verified', `Field proof for ticket ${ticket.ticketNumber} has been verified. Awaiting citizen approval.`);
    }
    else if (verificationResult === 'FAIL') {
        await (0, notifications_1.notifyTicketStakeholders)(id, 'FIELD_PROOF_REJECTED', 'Field Proof Rejected', `Field proof for ticket ${ticket.ticketNumber} did not match the reported issue. Please re-submit.`);
    }
    res.json({ fieldProof, verificationResult, verificationDetails });
}));
router.post('/media/presigned-url', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { fileName, mimeType, type } = zod_1.z.object({
        fileName: zod_1.z.string(),
        mimeType: zod_1.z.string(),
        type: zod_1.z.enum(['media', 'thumbnail']).default('media'),
    }).parse(req.body);
    const result = await (0, media_1.getPresignedMediaUploadUrl)(fileName, mimeType, req.user.userId, type);
    res.json(result);
}));
router.post('/media/upload-complete', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { s3Key, bucket, fileName, mimeType, fileSize, ticketId, isFieldProof, isLiveCapture } = zod_1.z.object({
        s3Key: zod_1.z.string(),
        bucket: zod_1.z.string(),
        fileName: zod_1.z.string(),
        mimeType: zod_1.z.string(),
        fileSize: zod_1.z.number().positive(),
        ticketId: zod_1.z.string().uuid().optional(),
        isFieldProof: zod_1.z.boolean().default(false),
        isLiveCapture: zod_1.z.boolean().default(false),
    }).parse(req.body);
    const ticket = ticketId ? await prisma_1.default.ticket.findUnique({ where: { id: ticketId } }) : null;
    if (ticketId && !ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    const mediaId = (0, uuid_1.v4)();
    const type = (0, media_2.getMediaType)(mimeType);
    await prisma_1.default.media.create({
        data: {
            id: mediaId,
            ticketId: (ticket?.id ?? undefined),
            uploadedById: req.user.userId,
            type: type.toUpperCase(),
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
exports.default = router;
//# sourceMappingURL=tickets.js.map