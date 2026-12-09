import { Worker } from 'bullmq';
import { queues, queueEvents } from '../lib/queues';
import { redis } from '../lib/redis';
import prisma from '../lib/prisma';
import { classifyTicket, generateEmbedding, verifyBeforeAfter, analyzeRepeatFailure } from '../services/gemini';
import { findNearbyTickets, mergeTickets, checkGeofence } from '../services/spatial';
import { notifyTicketStakeholders, createInAppNotification } from '../services/notifications';
import { checkSlaBreaches, scheduleSlaCheck, pauseSlaClock, resumeSlaClock } from '../services/sla';
import { Prisma } from '@prisma/client';

console.log('Starting background workers...');

new Worker('ai-classification', async (job) => {
  const { ticketId } = job.data;
  
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, include: { media: true } });
  if (!ticket) return;
  
  const mediaBase64: string[] = [];
  for (const m of ticket.media.slice(0, 3)) {
    // In production, fetch from S3 and convert to base64
    // For now, skip media processing in worker
  }
  
  const result = await classifyTicket(ticket.title, ticket.description || '', mediaBase64);
  
  if (result.confidence >= 0.75 && ticket.status === 'TRIAGE_QUEUE') {
    const department = await prisma.department.findUnique({ where: { slug: result.departmentSlug } });
    const category = department ? await prisma.category.findFirst({ where: { departmentId: department.id, slug: result.categorySlug } }) : null;
    
    if (department && category) {
      await prisma.ticket.update({
        where: { id: ticketId },
        data: {
          departmentId: department.id,
          categoryId: category.id,
          severity: result.severity,
          priority: result.severity === 'Critical' ? 'CRITICAL' : result.severity === 'High' ? 'HIGH' : 'STANDARD',
          status: 'ROUTED',
          aiClassification: result as any,
          aiConfidence: result.confidence,
        },
      });
      
      await scheduleSlaCheck(ticketId);
      await notifyTicketStakeholders(ticketId, 'TICKET_ROUTED', 'Ticket Routed', `Ticket ${ticket.ticketNumber} has been routed to ${department.name}.`);
    }
  }
}, { connection: redis });

new Worker('ticket-processing', async (job) => {
  const { name, data } = job;
  
  if (name === 'process-merged-ticket') {
    const { canonicalTicketId, newReporterId } = data;
    
    await prisma.ticketReporter.create({
      data: { ticketId: canonicalTicketId, userId: newReporterId, isOriginalReporter: false },
    });
    
    await prisma.ticket.update({
      where: { id: canonicalTicketId },
      data: { reportCount: { increment: 1 } },
    });
    
    const canonical = await prisma.ticket.findUnique({ where: { id: canonicalTicketId }, include: { reporters: { include: { user: true } } } });
    if (canonical) {
      await notifyTicketStakeholders(canonicalTicketId, 'TICKET_MERGED', 'Report Merged', `Your report has been merged with ${canonical.ticketNumber}. You are now a co-reporter.`);
    }
  }
  
  if (name === 'check-deduplication') {
    const { ticketId, latitude, longitude, embedding } = data;
    
    const nearby = await findNearbyTickets(latitude, longitude, embedding, ticketId);
    if (nearby.length > 0) {
      await mergeTickets(nearby[0].ticketId, ticketId, data.reporterId);
    }
  }
}, { connection: redis });

new Worker('field-proof-verification', async (job) => {
  const { fieldProofId } = job.data;
  
  const fieldProof = await prisma.fieldProof.findUnique({
    where: { id: fieldProofId },
    include: { ticket: { include: { media: { where: { isFieldProof: false }, take: 1 } } }, media: true },
  });
  
  if (!fieldProof || !fieldProof.ticket.media[0]) return;
  
  // Fetch media from S3 and run verification
  // This is a placeholder - in production, download from S3 and convert to base64
  const result = await verifyBeforeAfter('', '', fieldProof.media.mimeType, fieldProof.ticket.description || '');
  
  await prisma.fieldProof.update({
    where: { id: fieldProofId },
    data: { verificationResult: result.result, verificationDetails: { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence }, verifiedAt: new Date(), verifiedById: 'system' },
  });
  
  await prisma.media.update({ where: { id: fieldProof.mediaId }, data: { verificationResult: result.result, verificationDetails: { reasoning: result.reasoning, issues: result.issues, confidence: result.confidence } } });
  
  if (result.result === 'PASS') {
    await prisma.ticket.update({ where: { id: fieldProof.ticketId }, data: { status: 'PENDING_CITIZEN_VERIFICATION' } });
    await pauseSlaClock(fieldProof.ticketId);
    await notifyTicketStakeholders(fieldProof.ticketId, 'FIELD_PROOF_VERIFIED', 'Field Proof Verified', `Field proof for ticket ${fieldProof.ticket.ticketNumber} has been verified. Awaiting citizen approval.`);
  } else if (result.result === 'FAIL') {
    await notifyTicketStakeholders(fieldProof.ticketId, 'FIELD_PROOF_REJECTED', 'Field Proof Rejected', `Field proof for ticket ${fieldProof.ticket.ticketNumber} did not match the reported issue. Please re-submit.`);
  }
}, { connection: redis });

new Worker('repeat-failure-detection', async (job) => {
  const { ticketId, trigger } = job.data;
  
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { media: { take: 1 }, department: true, category: true },
  });
  if (!ticket) return;
  
  if (trigger === 'dispute') {
    const closedTickets = await (prisma as any).ticket.findMany({
      where: {
        status: 'CLOSED',
        canonicalTicketId: null,
        departmentId: ticket.departmentId,
        createdAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
        location: { not: null },
      } as any,
      take: 50,
    });
    
    for (const closed of closedTickets) {
      const distance = await checkGeofence(ticket.id, Number((closed as any).location.coordinates[1]), Number((closed as any).location.coordinates[0]));
      if (distance.withinGeofence) {
        const analysis = await analyzeRepeatFailure(
          closed.title, closed.description || '',
          ticket.title, ticket.description || '',
          [], []
        );
        
        if (analysis.isRepeatFailure && (analysis.semanticSimilarity >= 0.82 || analysis.vlmSimilarity >= 0.75)) {
          await prisma.repeatFailure.create({
            data: {
              originalTicketId: closed.id,
              newTicketId: ticket.id,
              distanceMeters: distance.distanceMeters,
              daysBetween: Math.floor((Date.now() - closed.closedAt!.getTime()) / (1000 * 60 * 60 * 24)),
              semanticSimilarity: analysis.semanticSimilarity,
              vlmSimilarity: analysis.vlmSimilarity,
              responsibleCrewId: closed.assignedCrewId ?? undefined,
              responsibleDepartmentId: closed.departmentId,
              penaltyPoints: 10,
              escalatedToAuditor: true,
            },
          });
          
          const auditors = await prisma.user.findMany({ where: { role: 'CITY_AUDITOR', isActive: true } });
          for (const auditor of auditors) {
            await createInAppNotification(auditor.id, 'REPEAT_FAILURE_DETECTED', 'Repeat Failure Detected', `Ticket ${ticket.ticketNumber} appears to be a repeat failure of ${closed.ticketNumber}.`, ticket.id, ['PUSH', 'IN_APP', 'EMAIL'], { ticketId: ticket.id, originalTicketId: closed.id });
          }
          
          await notifyTicketStakeholders(ticket.id, 'REPEAT_FAILURE', 'Repeat Failure Detected', `This ticket has been flagged as a potential repeat failure.`);
        }
      }
    }
  }
  
  if (trigger === 'closure') {
    // Check for future tickets that might be repeat failures
  }
}, { connection: redis });

new Worker('sla-monitoring', async (job) => {
  const { name, data } = job;
  
  if (name === 'check-ticket-sla') {
    const { ticketId } = data;
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (ticket && ticket.slaDueAt && ticket.slaDueAt < new Date() && !['CLOSED', 'CANCELLED'].includes(ticket.status)) {
      await checkSlaBreaches();
    }
  }
  
  if (name === 'check-all-sla') {
    await checkSlaBreaches();
  }
}, { connection: redis });

new Worker('notifications', async (job) => {
  const { userId, type, title, body, channels, payload } = job.data;
  
  // Process notifications - this would send actual emails, SMS, push
  console.log(`Processing notification for user ${userId}: ${title}`);
}, { connection: redis });

new Worker('offline-sync', async (job) => {
  const { crewId, operations } = job.data;
  
  for (const op of operations) {
    await prisma.offlineSyncQueue.update({
      where: { id: op.id },
      data: { status: 'synced', syncedAt: new Date() },
    });
  }
}, { connection: redis });

console.log('All workers started');

process.on('SIGTERM', async () => {
  console.log('Shutting down workers...');
  process.exit(0);
});


