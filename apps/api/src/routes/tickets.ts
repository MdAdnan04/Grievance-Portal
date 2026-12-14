import { Router, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/errorHandler';
import { authenticate, AuthenticatedRequest, authorize } from '../middleware/auth';
import { createTicketSchema, updateTicketSchema, ticketQuerySchema, citizenVerificationSchema, fieldProofSchema, adminCloseSchema } from '../utils/validators';
import prisma from '../lib/prisma';
import { addJob } from '../lib/queues';
import { classifyTicket, generateEmbedding, verifyBeforeAfter, analyzeRepeatFailure } from '../services/gemini';
import { findDepartmentByLocation, findNearbyTickets, mergeTickets, checkGeofence, calculateSlaDueDate } from '../services/spatial';
import { notifyTicketStakeholders, createInAppNotification, notifyAdmins } from '../services/notifications';
import { pauseSlaClock, resumeSlaClock, scheduleSlaCheck, checkSlaBreaches } from '../services/sla';
import { evaluateKeywordPriority } from '../services/priorityKeywords';
import { detectAndEscalateRepeatIssue } from '../services/repeatDetection';
import { processMediaUpload, getPresignedMediaUploadUrl, getMediaDownloadUrl } from '../services/media';
import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { getMediaType } from '../services/media';

const router = Router();
const generateFourDigitCode = () => String(Math.floor(1000 + Math.random() * 9000));
const ADMIN_OVERRIDE_HOURS = Number(process.env.ADMIN_OVERRIDE_HOURS || 48);

router.post('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const data = createTicketSchema.parse(req.body);
  const userId = req.user!.userId;
  
  const embeddingResult = await generateEmbedding(data.title + ' ' + (data.description || ''));
  
  const nearbyTickets = await findNearbyTickets(
    data.location.latitude,
    data.location.longitude,
    embeddingResult.embedding
  );
  
  let canonicalTicketId: string | null = null;
  let isNewCanonical = true;
  
  if (nearbyTickets.length > 0) {
    canonicalTicketId = nearbyTickets[0].ticketId;
    isNewCanonical = false;
    
    await mergeTickets(canonicalTicketId, uuidv4(), userId);
    
    await addJob('ticketProcessing', 'process-merged-ticket', {
      canonicalTicketId,
      newReporterId: userId,
    });
  }
  
  const aiClassification = await classifyTicket(data.title, data.description || '');
  
  const department = await prisma.department.findUnique({ where: { slug: aiClassification.departmentSlug } });
  if (!department) throw new AppError(400, 'Department not found');
  
  const category = await prisma.category.findFirst({
    where: { departmentId: department.id, slug: aiClassification.categorySlug, isActive: true },
  });
  if (!category) throw new AppError(400, 'Category not found');
  
  const spatialDept = await findDepartmentByLocation(data.location.latitude, data.location.longitude);
  const finalDepartmentId = spatialDept?.departmentId || department.id;
  const finalCategoryId = category.id;
  
  const status = aiClassification.confidence >= 0.75 ? 'ROUTED' : 'TRIAGE_QUEUE';
  const dbStatus = status === 'TRIAGE_QUEUE' ? 'TRIAGEQUEUE' : status;
  const aiPriority =
    aiClassification.severity === 'Critical'
      ? 'CRITICAL'
      : aiClassification.severity === 'High'
        ? 'HIGH'
        : aiClassification.severity === 'Low'
          ? 'LOW'
          : 'STANDARD';
  const keywordEval = await evaluateKeywordPriority(
    `${data.title} ${data.description || ''}`,
    aiPriority
  );
  const priority = keywordEval.finalPriority;
  const slaDueAt = await calculateSlaDueDate(finalCategoryId, priority);

  const ticketId = uuidv4();
  const locationBytes = Buffer.from(
    JSON.stringify({ type: 'Point', coordinates: [data.location.longitude, data.location.latitude] })
  );
  const aiClassificationJson = JSON.stringify({
    departmentSlug: aiClassification.departmentSlug,
    categorySlug: aiClassification.categorySlug,
    severity: aiClassification.severity,
    confidence: aiClassification.confidence,
    reasoning: aiClassification.reasoning,
  });

  await prisma.$executeRaw`
    INSERT INTO tickets (
      id,
      ticket_number,
      title,
      description,
      location,
      location_accuracy_meters,
      location_verified,
      address,
      department_id,
      category_id,
      severity,
      priority,
      status,
      ai_classification,
      ai_confidence,
      sla_due_at,
      matched_keyword,
      closure_code,
      created_by
    ) VALUES (
      ${ticketId}::uuid,
      NULL,
      ${data.title},
      ${data.description ?? null},
      ${locationBytes},
      ${data.location.accuracy ? Math.round(data.location.accuracy) : null},
      ${!!data.location.accuracy && data.location.accuracy <= 50},
      ${data.address ?? null},
      ${finalDepartmentId}::uuid,
      ${finalCategoryId}::uuid,
      ${aiClassification.severity},
      ${priority}::"TicketPriority",
      ${dbStatus}::"TicketStatus",
      ${aiClassificationJson}::jsonb,
      ${aiClassification.confidence},
      ${slaDueAt},
      ${keywordEval.matchedKeyword},
      ${generateFourDigitCode()},
      ${userId}::uuid
    )
  `;

  const ticket = await prisma.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    include: {
      department: true,
      category: true,
      createdBy: { select: { id: true, name: true, phone: true } },
    },
  });
  
  await prisma.ticketReporter.create({
    data: { ticketId: ticket.id, userId, isOriginalReporter: true },
  });

  const repeatCheck = await detectAndEscalateRepeatIssue({
    newTicketId: ticket.id,
    newTicketNumber: ticket.ticketNumber,
    title: ticket.title,
    description: ticket.description || '',
    latitude: data.location.latitude,
    longitude: data.location.longitude,
    categoryId: finalCategoryId,
    departmentId: finalDepartmentId,
    currentPriority: priority,
  });
  if (repeatCheck.isRepeated) {
    (ticket as any).isRepeated = true;
    ticket.priority = repeatCheck.escalatedPriority;
  }
  
  if (data.mediaIds && data.mediaIds.length > 0) {
    await prisma.media.updateMany({
      where: { id: { in: data.mediaIds } },
      data: { ticketId: ticket.id },
    });
  }
  
  await addJob('aiClassification', 'enhance-classification', { ticketId: ticket.id });
  await scheduleSlaCheck(ticket.id);
  
  await notifyTicketStakeholders(
    ticket.id,
    'TICKET_CREATED',
    'New Ticket Submitted',
    `Your ticket ${ticket.ticketNumber} has been submitted. Your 4-digit closure code is ${ticket.closureCode}.`,
    ['PUSH', 'IN_APP']
  );

  const overview = ticket.description ? `${ticket.title} — ${ticket.description.slice(0, 120)}` : ticket.title;
  await notifyAdmins(
    'NEW_TICKET',
    `New Ticket #${ticket.ticketNumber} Raised`,
    `[${ticket.priority}] ${ticket.department?.name ?? 'Triage Queue'} · By ${ticket.createdBy.name} (${ticket.createdBy.phone}): ${overview}`,
    ticket.id,
    { ticketNumber: ticket.ticketNumber, priority: ticket.priority }
  );
  
  res.status(201).json({ ticket });
}));

router.get('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = ticketQuerySchema.parse(req.query);
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  const where: any = {};
  
  if (userRole === 'CITIZEN') {
    where.reporters = { some: { userId } };
  } else if (userRole === 'FIELD_CREW') {
    where.assignedCrewId = userId;
  } else if (userRole === 'DEPT_SUPERVISOR') {
    where.OR = [
      { assignedSupervisorId: userId },
      { department: { users: { some: { id: userId, role: 'DEPT_SUPERVISOR' } } } },
    ];
  }
  
  if (query.status) where.status = query.status;
  if (query.priority) where.priority = query.priority;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.categoryId) where.categoryId = query.categoryId;
  if (query.assignedCrewId) where.assignedCrewId = query.assignedCrewId;
  if (query.fromDate || query.toDate) {
    where.createdAt = {};
    if (query.fromDate) where.createdAt.gte = new Date(query.fromDate);
    if (query.toDate) where.createdAt.lte = new Date(query.toDate);
  }
  
  if (query.latitude && query.longitude && query.radius) {
    where.location = {
      // Using raw query for spatial filtering
    };
  }
  
  const isStaffView = userRole !== 'CITIZEN';
  const [rawTickets, total] = await Promise.all([
    prisma.ticket.findMany({
      where,
      include: {
        department: { select: { id: true, name: true, slug: true } },
        category: { select: { id: true, name: true, slug: true } },
        assignedCrew: { select: { id: true, name: true } },
        assignedSupervisor: { select: { id: true, name: true } },
        closedBy: { select: { id: true, name: true, role: true } },
        media: { where: { isFieldProof: false }, take: 1, orderBy: { createdAt: 'asc' } },
        reporters: { include: { user: { select: { id: true, name: true } } } },
        _count: { select: { reporters: true, verifications: true } },
      },
      orderBy: isStaffView
        ? [{ priority: 'desc' }, { slaDueAt: 'asc' }, { createdAt: 'desc' }]
        : { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.ticket.count({ where }),
  ]);

  const tickets = isStaffView
    ? [
        ...rawTickets.filter((t) => t.status !== 'CLOSED' && t.status !== 'CANCELLED'),
        ...rawTickets.filter((t) => t.status === 'CLOSED' || t.status === 'CANCELLED'),
      ]
    : rawTickets;

  res.json({ tickets, total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) });
}));

router.get('/nearby', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { latitude, longitude, radius = 1000 } = z.object({
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    radius: z.coerce.number().positive().max(50000).default(1000),
  }).parse(req.query);
  
  const tickets = await prisma.$queryRaw<any[]>`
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

router.get('/stats', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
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
    pendingVerification,
    slaBreaches,
    byStatus,
    byPriority,
    byDepartment,
  ] = await Promise.all([
    prisma.ticket.count({ where: { ...where, canonicalTicketId: null } }),
    prisma.ticket.count({ where: { ...where, canonicalTicketId: null, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
    prisma.ticket.count({ where: { ...where, status: 'TRIAGE_QUEUE' } }),
    prisma.ticket.count({ where: { ...where, status: 'PENDING_CITIZEN_VERIFICATION' } }),
    prisma.ticket.count({ where: { ...where, slaDueAt: { lt: new Date() }, status: { notIn: ['CLOSED', 'CANCELLED'] } } }),
    prisma.ticket.groupBy({ by: ['status'], where: { ...where, canonicalTicketId: null }, _count: true }),
    prisma.ticket.groupBy({ by: ['priority'], where: { ...where, canonicalTicketId: null }, _count: true }),
    prisma.ticket.groupBy({ by: ['departmentId'], where: { ...where, canonicalTicketId: null }, _count: true }),
  ]);
  
  res.json({
    totalTickets,
    openTickets,
    triageQueue,
    pendingVerification,
    slaBreaches,
    byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status as string]: s._count }), {}),
    byPriority: byPriority.reduce((acc, p) => ({ ...acc, [p.priority]: p._count }), {}),
    byDepartment: byDepartment.reduce((acc, d) => ({ ...acc, [d.departmentId as string]: d._count }), {}),
  });
}));

router.get('/:id', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      department: true,
      category: true,
      assignedCrew: { select: { id: true, name: true, phone: true, avatarUrl: true } },
      assignedSupervisor: { select: { id: true, name: true, phone: true } },
      closedBy: { select: { id: true, name: true, role: true } },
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
  
  if (!ticket) throw new AppError(404, 'Ticket not found');
  
  const userId = req.user!.userId;
  const userRole = req.user!.role;
  
  if (userRole === 'CITIZEN') {
    const isReporter = ticket.reporters.some(r => r.userId === userId);
    if (!isReporter) throw new AppError(403, 'Access denied');
  }

  let adminOverrideCode: string | null = null;
  let adminOverrideUnlocked = false;
  let overrideUnlockAt: Date | null = null;

  if (ticket.status === 'PENDING_CITIZEN_VERIFICATION' && ticket.pendingVerificationAt) {
    overrideUnlockAt = new Date(ticket.pendingVerificationAt.getTime() + ADMIN_OVERRIDE_HOURS * 3600 * 1000);
    adminOverrideUnlocked = Date.now() >= overrideUnlockAt.getTime();

    if (adminOverrideUnlocked && ['ADMIN', 'DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR'].includes(userRole)) {
      if (!ticket.adminOverrideCode) {
        adminOverrideCode = generateFourDigitCode();
        await prisma.ticket.update({
          where: { id },
          data: { adminOverrideCode },
        });
      } else {
        adminOverrideCode = ticket.adminOverrideCode;
      }
    }
  }

  const sanitizedTicket = {
    ...ticket,
    closureCode: userRole === 'CITIZEN' ? ticket.closureCode : undefined,
    adminOverrideCode: ['ADMIN', 'DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR'].includes(userRole)
      ? adminOverrideCode
      : undefined,
    adminOverrideUnlocked,
    overrideUnlockAt,
  };

  res.json({ ticket: sanitizedTicket });
}));

router.patch('/:id', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = updateTicketSchema.parse(req.body);
  
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw new AppError(404, 'Ticket not found');
  
  const oldStatus = ticket.status;
  const newStatus = data.status || ticket.status;

  if (newStatus === 'CLOSED' && oldStatus !== 'CLOSED') {
    throw new AppError(
      403,
      `Tickets cannot be closed directly. The citizen must enter their 4-digit closure code, or wait ${ADMIN_OVERRIDE_HOURS}h for the admin override code.`,
      'DIRECT_CLOSE_FORBIDDEN'
    );
  }

  const updateData: any = { ...data };
  if (oldStatus !== newStatus) {
    if (newStatus === 'PENDING_CITIZEN_VERIFICATION') {
      updateData.pendingVerificationAt = new Date();
      await pauseSlaClock(id);
    } else if (String(oldStatus) === 'PENDING_CITIZEN_VERIFICATION' && newStatus as string !== 'PENDING_CITIZEN_VERIFICATION') {
      await resumeSlaClock(id);
    }
  }
  
  if (data.assignedCrewId && !data.assignedSupervisorId) {
    const crew = await prisma.user.findUnique({ where: { id: data.assignedCrewId } });
    if (crew?.role !== 'FIELD_CREW') throw new AppError(400, 'Assigned user must be field crew');
  }
  
  const updated = await prisma.ticket.update({
    where: { id },
    data: updateData,
    include: { department: true, category: true, assignedCrew: true, assignedSupervisor: true },
  });
  
  if (oldStatus !== newStatus) {
    await notifyTicketStakeholders(id, 'STATUS_CHANGED', 'Ticket Status Updated', `Ticket ${updated.ticketNumber} status changed from ${oldStatus} to ${newStatus}.`);
  }
  
  res.json({ ticket: updated });
}));

router.post('/:id/verify', authenticate, authorize('CITIZEN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = citizenVerificationSchema.parse(req.body);
  const userId = req.user!.userId;
  
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { reporters: true, media: { where: { isFieldProof: false } }, fieldProofs: { include: { media: true } } },
  });
  
  if (!ticket) throw new AppError(404, 'Ticket not found');
  if (ticket.status !== 'PENDING_CITIZEN_VERIFICATION') throw new AppError(400, 'Ticket not pending verification');
  if (!ticket.reporters.some(r => r.userId === userId)) throw new AppError(403, 'Not a reporter on this ticket');
  
  const existingVerification = await prisma.citizenVerification.findFirst({
    where: { ticketId: id, reporterId: userId },
  });
  
  if (existingVerification) throw new AppError(400, 'Already voted on this ticket');

  if (data.vote === 'approve') {
    if (!data.closureCode || data.closureCode !== ticket.closureCode) {
      throw new AppError(
        400,
        'Invalid 4-digit closure code. Please enter the 4-digit code shown on your ticket.',
        'INVALID_CLOSURE_CODE'
      );
    }
  }
  
  await prisma.$transaction(async (tx) => {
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
      
      await addJob('repeatFailureDetection', 'check-repeat-failure', { ticketId: id, trigger: 'dispute' });
      await resumeSlaClock(id);
      
      await createInAppNotification(userId, 'DISPUTE_FILED', 'Dispute Filed', `You have disputed ticket ${ticket.ticketNumber}. The issue has been reopened.`);
      
      await notifyTicketStakeholders(id, 'TICKET_DISPUTED', 'Ticket Disputed', `Ticket ${ticket.ticketNumber} has been disputed by a reporter.`);
    } else {
      const allReporters = ticket.reporters.filter(r => r.userId !== userId);
      const allApproved = allReporters.every(r => r.verificationVote === 'approve');
      const currentApprovals = ticket.reporters.filter(r => r.verificationVote === 'approve').length + 1;
      
      if (allReporters.length === 0 || (allApproved && currentApprovals === ticket.reporters.length)) {
        await tx.ticket.update({
          where: { id },
          data: { status: 'CLOSED', closedAt: new Date(), closedById: userId },
        });
        
        await addJob('repeatFailureDetection', 'check-repeat-failure', { ticketId: id, trigger: 'closure' });
        
        const citizenCloseMsg = `Ticket ${ticket.ticketNumber} was closed by the citizen using their 4-digit unique code.`;
        await notifyTicketStakeholders(id, 'TICKET_CLOSED', 'Ticket Closed by Citizen', citizenCloseMsg);
        await notifyAdmins('TICKET_CLOSED_BY_CITIZEN', `Ticket #${ticket.ticketNumber} Closed by Citizen`, citizenCloseMsg, id, { closedBy: 'citizen' });
      }
    }
  });
  
  res.json({ message: 'Verification recorded' });
}));

router.post('/:id/admin-close', authenticate, authorize('DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = adminCloseSchema.parse(req.body);
  const userId = req.user!.userId;

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw new AppError(404, 'Ticket not found');
  if (ticket.status !== 'PENDING_CITIZEN_VERIFICATION') {
    throw new AppError(400, 'Ticket must be in PENDING_CITIZEN_VERIFICATION to use admin override close');
  }
  if (!ticket.pendingVerificationAt) {
    throw new AppError(400, 'Verification timer has not started for this ticket');
  }

  const unlockAt = new Date(ticket.pendingVerificationAt.getTime() + ADMIN_OVERRIDE_HOURS * 3600 * 1000);
  if (Date.now() < unlockAt.getTime()) {
    const hoursLeft = Math.ceil((unlockAt.getTime() - Date.now()) / (3600 * 1000));
    throw new AppError(
      403,
      `Citizen still has time to enter their 4-digit code. Admin override unlocks in ${hoursLeft}h.`,
      'OVERRIDE_LOCKED'
    );
  }

  if (!ticket.adminOverrideCode || data.overrideCode !== ticket.adminOverrideCode) {
    throw new AppError(400, 'Invalid 4-digit admin override code', 'INVALID_OVERRIDE_CODE');
  }

  const updated = await prisma.ticket.update({
    where: { id },
    data: {
      status: 'CLOSED',
      closedAt: new Date(),
      closedById: userId,
      closedByOverride: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      entityType: 'Ticket',
      entityId: id,
      action: 'TICKET_CLOSED_BY_ADMIN_OVERRIDE',
      userId,
      newValues: { reason: data.reason ?? 'Citizen did not verify within override window' },
    },
  });

  await addJob('repeatFailureDetection', 'check-repeat-failure', { ticketId: id, trigger: 'closure' });
  const adminCloseMsg = `Ticket ${ticket.ticketNumber} was closed by Admin using the override code after the verification window expired.`;
  await notifyTicketStakeholders(id, 'TICKET_CLOSED', 'Ticket Closed by Admin', adminCloseMsg);
  await notifyAdmins('TICKET_CLOSED_BY_ADMIN', `Ticket #${ticket.ticketNumber} Closed by Admin`, adminCloseMsg, id, { closedBy: 'admin' });

  res.json({ ticket: updated });
}));

router.post('/:id/field-proof', authenticate, authorize('FIELD_CREW'), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const data = fieldProofSchema.parse(req.body);
  const crewId = req.user!.userId;
  
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) throw new AppError(404, 'Ticket not found');
  if (ticket.status !== 'PENDING_FIELD_PROOF' && ticket.status !== 'IN_PROGRESS') throw new AppError(400, 'Ticket not awaiting field proof');
  if (ticket.assignedCrewId !== crewId) throw new AppError(403, 'Not assigned to this ticket');
  
  const geofence = await checkGeofence(id, data.location.latitude, data.location.longitude);
  if (!geofence.withinGeofence) throw new AppError(400, `Location outside geofence (${Math.round(geofence.distanceMeters)}m from ticket)`);
  
  const media = await prisma.media.findUnique({ where: { id: data.mediaId } });
  if (!media || media.ticketId !== id) throw new AppError(400, 'Invalid media');
  if (!media.isLiveCapture) throw new AppError(400, 'Field proof must be live camera capture');
  
  const intakeMedia = await prisma.media.findFirst({ where: { ticketId: id, isFieldProof: false }, orderBy: { createdAt: 'asc' } });
  
  let verificationResult: 'PASS' | 'FAIL' | 'INCONCLUSIVE' = 'INCONCLUSIVE';
  let verificationDetails: any = {};
  
  if (intakeMedia) {
    const intakeUrl = await getMediaDownloadUrl(intakeMedia.id);
    const proofUrl = await getMediaDownloadUrl(media.id);
    
    if (intakeUrl && proofUrl) {
      const intakeResponse = await fetch(intakeUrl);
      const proofResponse = await fetch(proofUrl);
      
      if (intakeResponse.ok && proofResponse.ok) {
        const intakeBuffer = await intakeResponse.arrayBuffer();
        const proofBuffer = await proofResponse.arrayBuffer();
        
        const intakeBase64 = Buffer.from(intakeBuffer).toString('base64');
        const proofBase64 = Buffer.from(proofBuffer).toString('base64');
        
        const result = await verifyBeforeAfter(intakeBase64, proofBase64, media.mimeType, ticket.description || ticket.title);
        verificationResult = result.result;
        verificationDetails = { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence };
      }
    }
  }
  
  const fieldProof = await (prisma as any).fieldProof.create({
    data: {
      ticketId: id,
      crewId,
      mediaId: data.mediaId,
      gpsLocation: Prisma.sql`ST_SetSRID(ST_MakePoint(${data.location.longitude}, ${data.location.latitude}), 4326)::geography`,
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
  
  await prisma.media.update({ where: { id: data.mediaId }, data: { isFieldProof: true, verificationResult, verificationDetails } });
  
  if (verificationResult === 'PASS') {
    await prisma.ticket.update({
      where: { id },
      data: { status: 'PENDING_CITIZEN_VERIFICATION', pendingVerificationAt: new Date() },
    });
    await pauseSlaClock(id);
    await notifyTicketStakeholders(id, 'FIELD_PROOF_VERIFIED', 'Field Proof Verified', `Field proof for ticket ${ticket.ticketNumber} has been verified. Enter your 4-digit closure code on your ticket page to close it.`);
  } else if (verificationResult === 'FAIL') {
    await notifyTicketStakeholders(id, 'FIELD_PROOF_REJECTED', 'Field Proof Rejected', `Field proof for ticket ${ticket.ticketNumber} did not match the reported issue. Please re-submit.`);
  }
  
  res.json({ fieldProof, verificationResult, verificationDetails });
}));

router.post('/media/presigned-url', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { fileName, mimeType, type } = z.object({
    fileName: z.string(),
    mimeType: z.string(),
    type: z.enum(['media', 'thumbnail']).default('media'),
  }).parse(req.body);
  
  const result = await getPresignedMediaUploadUrl(fileName, mimeType, req.user!.userId, type);
  
  res.json(result);
}));

router.post('/media/upload-complete', authenticate, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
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

export default router;


