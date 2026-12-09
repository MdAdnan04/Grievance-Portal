"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.findDepartmentByLocation = findDepartmentByLocation;
exports.findNearbyTickets = findNearbyTickets;
exports.mergeTickets = mergeTickets;
exports.checkGeofence = checkGeofence;
exports.calculateSlaDueDate = calculateSlaDueDate;
exports.getTicketsInRadius = getTicketsInRadius;
const prisma_1 = __importDefault(require("../lib/prisma"));
const client_1 = require("@prisma/client");
async function findDepartmentByLocation(latitude, longitude) {
    const result = await prisma_1.default.$queryRaw `
    SELECT d.id as "departmentId", d.slug, d.name,
           CASE 
             WHEN d."wardPolygon" IS NOT NULL AND ST_Contains(d."wardPolygon", ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)) THEN 0.9
             WHEN d."zonePolygon" IS NOT NULL AND ST_Contains(d."zonePolygon", ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)) THEN 0.7
             WHEN d."assetPolygons" IS NOT NULL AND EXISTS (
               SELECT 1 FROM jsonb_array_elements(d."assetPolygons") AS ap(poly)
               WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::text), ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
             ) THEN 0.5
             ELSE 0.3
           END as confidence
    FROM "departments" d
    WHERE d."isActive" = true
      AND (
        (d."wardPolygon" IS NOT NULL AND ST_Contains(d."wardPolygon", ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)))
        OR (d."zonePolygon" IS NOT NULL AND ST_Contains(d."zonePolygon", ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)))
        OR (d."assetPolygons" IS NOT NULL AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(d."assetPolygons") AS ap(poly)
          WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::text), ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
        ))
      )
    ORDER BY confidence DESC
    LIMIT 1
  `;
    return result[0] || null;
}
async function findNearbyTickets(latitude, longitude, embedding, excludeTicketId) {
    const embeddingVector = `[${embedding.join(',')}]`;
    const result = await prisma_1.default.$queryRaw `
    SELECT t.id as "ticketId", t."ticketNumber",
           ST_Distance(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) as "distanceMeters",
           1 - (t.embeddings <=> ${embeddingVector}::vector) as "semanticSimilarity",
           t.status
    FROM "tickets" t
    WHERE t."canonicalTicketId" IS NULL
      AND t.status NOT IN ('CLOSED', 'CANCELLED')
      ${excludeTicketId ? client_1.Prisma.sql `AND t.id <> ${excludeTicketId}` : client_1.Prisma.empty}
      AND ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, 30)
      AND t.embeddings IS NOT NULL
      AND 1 - (t.embeddings <=> ${embeddingVector}::vector) >= 0.82
    ORDER BY "distanceMeters" ASC, "semanticSimilarity" DESC
    LIMIT 5
  `;
    return result;
}
async function mergeTickets(canonicalTicketId, newTicketId, newReporterId) {
    await prisma_1.default.$transaction(async (tx) => {
        const canonical = await tx.ticket.findUnique({ where: { id: canonicalTicketId } });
        const newTicket = await tx.ticket.findUnique({ where: { id: newTicketId } });
        if (!canonical || !newTicket)
            throw new Error('Ticket not found');
        await tx.ticket.update({
            where: { id: newTicketId },
            data: {
                canonicalTicketId,
                status: 'CANCELLED',
                cancellationReason: `Merged into ${canonical.ticketNumber}`,
            },
        });
        await tx.ticket.update({
            where: { id: canonicalTicketId },
            data: {
                reportCount: { increment: 1 },
            },
        });
        await tx.ticketReporter.create({
            data: {
                ticketId: canonicalTicketId,
                userId: newReporterId,
                isOriginalReporter: false,
            },
        });
        const media = await tx.media.findMany({ where: { ticketId: newTicketId } });
        await tx.media.updateMany({
            where: { ticketId: newTicketId },
            data: { ticketId: canonicalTicketId },
        });
        await tx.fieldProof.updateMany({
            where: { ticketId: newTicketId },
            data: { ticketId: canonicalTicketId },
        });
        await tx.citizenVerification.updateMany({
            where: { ticketId: newTicketId },
            data: { ticketId: canonicalTicketId },
        });
        await tx.notification.updateMany({
            where: { ticketId: newTicketId },
            data: { ticketId: canonicalTicketId },
        });
        await tx.repeatFailure.updateMany({
            where: { newTicketId },
            data: { newTicketId: canonicalTicketId },
        });
    });
}
async function checkGeofence(ticketId, latitude, longitude) {
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id: ticketId },
        select: { location: true },
    });
    if (!ticket)
        throw new Error('Ticket not found');
    const result = await prisma_1.default.$queryRaw `
    SELECT ST_Distance(
      ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
      ${ticket.location}::geography
    ) as distance
  `;
    const distanceMeters = result[0]?.distance || 999999;
    return {
        withinGeofence: distanceMeters <= 50,
        distanceMeters,
    };
}
async function calculateSlaDueDate(categoryId, priority, fromTime = new Date()) {
    const policy = await prisma_1.default.slaPolicy.findUnique({
        where: { categoryId_priority: { categoryId, priority } },
    });
    let hours = 120;
    if (policy) {
        hours = policy.resolutionHours;
    }
    else {
        const category = await prisma_1.default.category.findUnique({ where: { id: categoryId } });
        if (category && category.slaHours) {
            const slaHours = category.slaHours;
            hours = slaHours[priority] || 120;
        }
    }
    return new Date(fromTime.getTime() + hours * 60 * 60 * 1000);
}
async function getTicketsInRadius(latitude, longitude, radiusMeters, statuses) {
    const where = statuses && statuses.length > 0
        ? client_1.Prisma.sql `AND t.status IN (${client_1.Prisma.join(statuses)})`
        : client_1.Prisma.empty;
    return prisma_1.default.$queryRaw `
    SELECT t.*, 
           ST_Distance(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) as distance_meters
    FROM "tickets" t
    WHERE ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, ${radiusMeters})
      ${where}
    ORDER BY distance_meters ASC
  `;
}
//# sourceMappingURL=spatial.js.map