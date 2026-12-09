import prisma from '../lib/prisma';
import { Prisma } from '@prisma/client';

export interface SpatialDepartment {
  departmentId: string;
  slug: string;
  name: string;
  confidence: number;
}

export interface NearbyTicket {
  ticketId: string;
  ticketNumber: string;
  distanceMeters: number;
  semanticSimilarity: number;
  status: string;
}

export async function findDepartmentByLocation(
  latitude: number,
  longitude: number
): Promise<SpatialDepartment | null> {
  try {
    const result = await prisma.$queryRaw<SpatialDepartment[]>`
      SELECT d.id as "departmentId", d.slug, d.name,
             CASE 
               WHEN d.ward_polygon IS NOT NULL AND ST_Contains(d.ward_polygon, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)) THEN 0.9
               WHEN d.zone_polygon IS NOT NULL AND ST_Contains(d.zone_polygon, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)) THEN 0.7
               WHEN d.asset_polygons IS NOT NULL AND EXISTS (
                 SELECT 1 FROM jsonb_array_elements(d.asset_polygons) AS ap(poly)
                 WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::text), ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
               ) THEN 0.5
               ELSE 0.3
             END as confidence
      FROM departments d
      WHERE d.is_active = true
        AND (
          (d.ward_polygon IS NOT NULL AND ST_Contains(d.ward_polygon, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)))
          OR (d.zone_polygon IS NOT NULL AND ST_Contains(d.zone_polygon, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)))
          OR (d.asset_polygons IS NOT NULL AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(d.asset_polygons) AS ap(poly)
            WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::text), ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
          ))
        )
      ORDER BY confidence DESC
      LIMIT 1
    `;
    
    return result[0] || null;
  } catch {
    return null;
  }
}

export async function findNearbyTickets(
  latitude: number,
  longitude: number,
  embedding: number[],
  excludeTicketId?: string
): Promise<NearbyTicket[]> {
  try {
    const embeddingVector = `[${embedding.join(',')}]`;
    
    const result = await prisma.$queryRaw<NearbyTicket[]>`
      SELECT t.id as "ticketId", t.ticket_number as "ticketNumber",
             ST_Distance(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) as "distanceMeters",
             1 - (t.embeddings <=> ${embeddingVector}::vector) as "semanticSimilarity",
             t.status
      FROM tickets t
      WHERE t.canonical_ticket_id IS NULL
        AND t.status NOT IN ('CLOSED', 'CANCELLED')
        ${excludeTicketId ? Prisma.sql`AND t.id <> ${excludeTicketId}` : Prisma.empty}
        AND ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, 30)
        AND t.embeddings IS NOT NULL
        AND 1 - (t.embeddings <=> ${embeddingVector}::vector) >= 0.82
      ORDER BY "distanceMeters" ASC, "semanticSimilarity" DESC
      LIMIT 5
    `;
    
    return result;
  } catch {
    return [];
  }
}

export async function mergeTickets(
  canonicalTicketId: string,
  newTicketId: string,
  newReporterId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const canonical = await tx.ticket.findUnique({ where: { id: canonicalTicketId } });
    const newTicket = await tx.ticket.findUnique({ where: { id: newTicketId } });
    
    if (!canonical || !newTicket) throw new Error('Ticket not found');
    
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

export async function checkGeofence(
  ticketId: string,
  latitude: number,
  longitude: number
): Promise<{ withinGeofence: boolean; distanceMeters: number }> {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { location: true } as any,
  });
  
  if (!ticket) throw new Error('Ticket not found');
  
  const result = await prisma.$queryRaw<{ distance: number }[]>`
    SELECT ST_Distance(
      ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
      ${(ticket as any).location}::geography
    ) as distance
  `;
  
  const distanceMeters = result[0]?.distance || 999999;
  
  return {
    withinGeofence: distanceMeters <= 50,
    distanceMeters,
  };
}

export async function calculateSlaDueDate(
  categoryId: string,
  priority: 'LOW' | 'STANDARD' | 'HIGH' | 'CRITICAL',
  fromTime: Date = new Date()
): Promise<Date> {
  let hours = 120;

  try {
    const policies = await prisma.$queryRaw<{ resolution_hours: number }[]>`
      SELECT resolution_hours
      FROM sla_policies
      WHERE category_id = ${categoryId}::uuid
        AND priority = ${priority}::"TicketPriority"
        AND is_active = true
      LIMIT 1
    `;
    if (policies[0]?.resolution_hours) {
      hours = policies[0].resolution_hours;
      return new Date(fromTime.getTime() + hours * 60 * 60 * 1000);
    }
  } catch {
    // Fall back to category slaHours below
  }

  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (category && category.slaHours) {
    const slaHours = category.slaHours as Record<string, number>;
    const titleKey = priority.charAt(0) + priority.slice(1).toLowerCase();
    hours = slaHours[priority] || slaHours[titleKey] || 120;
  }

  return new Date(fromTime.getTime() + hours * 60 * 60 * 1000);
}

export async function getTicketsInRadius(
  latitude: number,
  longitude: number,
  radiusMeters: number,
  statuses?: string[]
): Promise<any[]> {
  const where = statuses && statuses.length > 0
    ? Prisma.sql`AND t.status IN (${Prisma.join(statuses)})`
    : Prisma.empty;
  
  return prisma.$queryRaw`
    SELECT t.*, 
           ST_Distance(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography) as distance_meters
    FROM "tickets" t
    WHERE ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, ${radiusMeters})
      ${where}
    ORDER BY distance_meters ASC
  `;
}

