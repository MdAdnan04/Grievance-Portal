"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bullmq_1 = require("bullmq");
const redis_1 = require("../lib/redis");
const prisma_1 = __importDefault(require("../lib/prisma"));
const gemini_1 = require("../services/gemini");
const spatial_1 = require("../services/spatial");
const notifications_1 = require("../services/notifications");
const sla_1 = require("../services/sla");
console.log('Starting background workers...');
new bullmq_1.Worker('ai-classification', async (job) => {
    const { ticketId } = job.data;
    const ticket = await prisma_1.default.ticket.findUnique({ where: { id: ticketId }, include: { media: true } });
    if (!ticket)
        return;
    const mediaBase64 = [];
    for (const m of ticket.media.slice(0, 3)) {
        // In production, fetch from S3 and convert to base64
        // For now, skip media processing in worker
    }
    const result = await (0, gemini_1.classifyTicket)(ticket.title, ticket.description || '', mediaBase64);
    if (result.confidence >= 0.75 && ticket.status === 'TRIAGE_QUEUE') {
        const department = await prisma_1.default.department.findUnique({ where: { slug: result.departmentSlug } });
        const category = department ? await prisma_1.default.category.findFirst({ where: { departmentId: department.id, slug: result.categorySlug } }) : null;
        if (department && category) {
            await prisma_1.default.ticket.update({
                where: { id: ticketId },
                data: {
                    departmentId: department.id,
                    categoryId: category.id,
                    severity: result.severity,
                    priority: result.severity === 'Critical' ? 'CRITICAL' : result.severity === 'High' ? 'HIGH' : 'STANDARD',
                    status: 'ROUTED',
                    aiClassification: result,
                    aiConfidence: result.confidence,
                },
            });
            await (0, sla_1.scheduleSlaCheck)(ticketId);
            await (0, notifications_1.notifyTicketStakeholders)(ticketId, 'TICKET_ROUTED', 'Ticket Routed', `Ticket ${ticket.ticketNumber} has been routed to ${department.name}.`);
        }
    }
}, { connection: redis_1.redis });
new bullmq_1.Worker('ticket-processing', async (job) => {
    const { name, data } = job;
    if (name === 'process-merged-ticket') {
        const { canonicalTicketId, newReporterId } = data;
        await prisma_1.default.ticketReporter.create({
            data: { ticketId: canonicalTicketId, userId: newReporterId, isOriginalReporter: false },
        });
        await prisma_1.default.ticket.update({
            where: { id: canonicalTicketId },
            data: { reportCount: { increment: 1 } },
        });
        const canonical = await prisma_1.default.ticket.findUnique({ where: { id: canonicalTicketId }, include: { reporters: { include: { user: true } } } });
        if (canonical) {
            await (0, notifications_1.notifyTicketStakeholders)(canonicalTicketId, 'TICKET_MERGED', 'Report Merged', `Your report has been merged with ${canonical.ticketNumber}. You are now a co-reporter.`);
        }
    }
    if (name === 'check-deduplication') {
        const { ticketId, latitude, longitude, embedding } = data;
        const nearby = await (0, spatial_1.findNearbyTickets)(latitude, longitude, embedding, ticketId);
        if (nearby.length > 0) {
            await (0, spatial_1.mergeTickets)(nearby[0].ticketId, ticketId, data.reporterId);
        }
    }
}, { connection: redis_1.redis });
new bullmq_1.Worker('field-proof-verification', async (job) => {
    const { fieldProofId } = job.data;
    const fieldProof = await prisma_1.default.fieldProof.findUnique({
        where: { id: fieldProofId },
        include: { ticket: { include: { media: { where: { isFieldProof: false }, take: 1 } } }, media: true },
    });
    if (!fieldProof || !fieldProof.ticket.media[0])
        return;
    // Fetch media from S3 and run verification
    // This is a placeholder - in production, download from S3 and convert to base64
    const result = await (0, gemini_1.verifyBeforeAfter)('', '', fieldProof.media.mimeType, fieldProof.ticket.description || '');
    await prisma_1.default.fieldProof.update({
        where: { id: fieldProofId },
        data: { verificationResult: result.result, verificationDetails: { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence }, verifiedAt: new Date(), verifiedById: 'system' },
    });
    await prisma_1.default.media.update({ where: { id: fieldProof.mediaId }, data: { verificationResult: result.result, verificationDetails: { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence } } });
    if (result.result === 'PASS') {
        await prisma_1.default.ticket.update({ where: { id: fieldProof.ticketId }, data: { status: 'PENDING_CITIZEN_VERIFICATION' } });
        await (0, sla_1.pauseSlaClock)(fieldProof.ticketId);
        await (0, notifications_1.notifyTicketStakeholders)(fieldProof.ticketId, 'FIELD_PROOF_VERIFIED', 'Field Proof Verified', `Field proof for ticket ${fieldProof.ticket.ticketNumber} has been verified. Awaiting citizen approval.`);
    }
    else if (result.result === 'FAIL') {
        await (0, notifications_1.notifyTicketStakeholders)(fieldProof.ticketId, 'FIELD_PROOF_REJECTED', 'Field Proof Rejected', `Field proof for ticket ${fieldProof.ticket.ticketNumber} did not match the reported issue. Please re-submit.`);
    }
}, { connection: redis_1.redis });
new bullmq_1.Worker('repeat-failure-detection', async (job) => {
    const { ticketId, trigger } = job.data;
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id: ticketId },
        include: { media: { take: 1 }, department: true, category: true },
    });
    if (!ticket)
        return;
    if (trigger === 'dispute') {
        const closedTickets = await prisma_1.default.ticket.findMany({
            where: {
                status: 'CLOSED',
                canonicalTicketId: null,
                departmentId: ticket.departmentId,
                createdAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
                location: { not: null },
            },
            take: 50,
        });
        for (const closed of closedTickets) {
            const distance = await (0, spatial_1.checkGeofence)(ticket.id, Number(closed.location.coordinates[1]), Number(closed.location.coordinates[0]));
            if (distance.withinGeofence) {
                const analysis = await (0, gemini_1.analyzeRepeatFailure)(closed.title, closed.description || '', ticket.title, ticket.description || '', [], []);
                if (analysis.isRepeatFailure && (analysis.semanticSimilarity >= 0.82 || analysis.vlmSimilarity >= 0.75)) {
                    await prisma_1.default.repeatFailure.create({
                        data: {
                            originalTicketId: closed.id,
                            newTicketId: ticket.id,
                            distanceMeters: distance.distanceMeters,
                            daysBetween: Math.floor((Date.now() - closed.closedAt.getTime()) / (1000 * 60 * 60 * 24)),
                            semanticSimilarity: analysis.semanticSimilarity,
                            vlmSimilarity: analysis.vlmSimilarity,
                            responsibleCrewId: closed.assignedCrewId ?? undefined,
                            responsibleDepartmentId: closed.departmentId,
                            penaltyPoints: 10,
                            escalatedToAuditor: true,
                        },
                    });
                    const auditors = await prisma_1.default.user.findMany({ where: { role: 'CITY_AUDITOR', isActive: true } });
                    for (const auditor of auditors) {
                        await (0, notifications_1.createInAppNotification)(auditor.id, 'REPEAT_FAILURE_DETECTED', 'Repeat Failure Detected', `Ticket ${ticket.ticketNumber} appears to be a repeat failure of ${closed.ticketNumber}.`, ticket.id, ['PUSH', 'IN_APP', 'EMAIL'], { ticketId: ticket.id, originalTicketId: closed.id });
                    }
                    await (0, notifications_1.notifyTicketStakeholders)(ticket.id, 'REPEAT_FAILURE', 'Repeat Failure Detected', `This ticket has been flagged as a potential repeat failure.`);
                }
            }
        }
    }
    if (trigger === 'closure') {
        // Check for future tickets that might be repeat failures
    }
}, { connection: redis_1.redis });
new bullmq_1.Worker('sla-monitoring', async (job) => {
    const { name, data } = job;
    if (name === 'check-ticket-sla') {
        const { ticketId } = data;
        const ticket = await prisma_1.default.ticket.findUnique({ where: { id: ticketId } });
        if (ticket && ticket.slaDueAt && ticket.slaDueAt < new Date() && !['CLOSED', 'CANCELLED'].includes(ticket.status)) {
            await (0, sla_1.checkSlaBreaches)();
        }
    }
    if (name === 'check-all-sla') {
        await (0, sla_1.checkSlaBreaches)();
    }
}, { connection: redis_1.redis });
new bullmq_1.Worker('notifications', async (job) => {
    const { userId, type, title, body, channels, payload } = job.data;
    // Process notifications - this would send actual emails, SMS, push
    console.log(`Processing notification for user ${userId}: ${title}`);
}, { connection: redis_1.redis });
new bullmq_1.Worker('offline-sync', async (job) => {
    const { crewId, operations } = job.data;
    for (const op of operations) {
        await prisma_1.default.offlineSyncQueue.update({
            where: { id: op.id },
            data: { status: 'synced', syncedAt: new Date() },
        });
    }
}, { connection: redis_1.redis });
console.log('All workers started');
process.on('SIGTERM', async () => {
    console.log('Shutting down workers...');
    process.exit(0);
});
//# sourceMappingURL=index.js.map