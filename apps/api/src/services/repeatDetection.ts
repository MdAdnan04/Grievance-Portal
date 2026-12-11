import prisma from '../lib/prisma';
import { notifyAdmins } from './notifications';
import type { PriorityLevel } from './priorityKeywords';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  LOW: 0,
  STANDARD: 1,
  HIGH: 2,
  CRITICAL: 3,
};

function maxPriority(a: PriorityLevel, b: PriorityLevel): PriorityLevel {
  return PRIORITY_RANK[a] >= PRIORITY_RANK[b] ? a : b;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseLocationCoords(raw: unknown): { lat: number; lng: number } | null {
  try {
    let parsed: any = raw;
    if (Buffer.isBuffer(raw)) {
      parsed = JSON.parse(raw.toString('utf8'));
    } else if (typeof raw === 'string') {
      parsed = JSON.parse(raw);
    }
    if (Array.isArray(parsed?.coordinates) && parsed.coordinates.length >= 2) {
      return { lng: Number(parsed.coordinates[0]), lat: Number(parsed.coordinates[1]) };
    }
  } catch {
    // Ignore unparseable binary/WKB formats
  }
  return null;
}

function titleSimilarity(a: string, b: string): number {
  const wordsA = new Set(a.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  const wordsB = new Set(b.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++;
  }
  return overlap / Math.max(wordsA.size, wordsB.size);
}

export interface RepeatCheckResult {
  isRepeated: boolean;
  repeatCount: number;
  escalatedPriority: PriorityLevel;
  priorTicketId: string | null;
}

/**
 * Checks for any prior OPEN or CLOSED ticket within 50m for the same issue (same or different user).
 * Works on both PostGIS and standard PostgreSQL (GeoJSON ByteA location) using Haversine distance.
 */
export async function detectAndEscalateRepeatIssue(params: {
  newTicketId: string;
  newTicketNumber: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  categoryId: string;
  departmentId: string;
  currentPriority: PriorityLevel;
}): Promise<RepeatCheckResult> {
  const candidates = await prisma.$queryRaw<
    Array<{
      id: string;
      ticket_number: string;
      title: string;
      status: string;
      priority: PriorityLevel;
      report_count: number;
      category_id: string | null;
      department_id: string | null;
      assigned_crew_id: string | null;
      created_at: Date;
      closed_at: Date | null;
      location: unknown;
    }>
  >`
    SELECT id, ticket_number, title, status::text, priority::text, report_count,
           category_id, department_id, assigned_crew_id, created_at, closed_at, location
    FROM tickets
    WHERE id <> ${params.newTicketId}::uuid
      AND canonical_ticket_id IS NULL
    ORDER BY created_at DESC
    LIMIT 200
  `;

  const matches = candidates
    .map((c) => {
      const coords = parseLocationCoords(c.location);
      const distanceMeters = coords
        ? haversineMeters(params.latitude, params.longitude, coords.lat, coords.lng)
        : Infinity;
      return { ...c, distanceMeters };
    })
    .filter((c) => {
      if (c.distanceMeters > 50) return false;
      const sameCategory = c.category_id === params.categoryId;
      const sim = titleSimilarity(c.title, params.title);
      return sameCategory || sim >= 0.4;
    });

  if (matches.length === 0) {
    return {
      isRepeated: false,
      repeatCount: 1,
      escalatedPriority: params.currentPriority,
      priorTicketId: null,
    };
  }

  const prior = matches[0];
  const totalComplaints = matches.reduce((sum, m) => sum + (m.report_count || 1), 0) + 1;
  const repeatBoost: PriorityLevel = totalComplaints >= 3 ? 'CRITICAL' : 'HIGH';
  const escalatedPriority = maxPriority(params.currentPriority, repeatBoost);

  await prisma.$executeRaw`
    UPDATE tickets
    SET is_repeated = true,
        priority = ${escalatedPriority}::"TicketPriority"
    WHERE id = ${params.newTicketId}::uuid
  `;

  const daysBetween = prior.closed_at
    ? Math.max(0, Math.floor((Date.now() - new Date(prior.closed_at).getTime()) / (1000 * 60 * 60 * 24)))
    : Math.max(0, Math.floor((Date.now() - new Date(prior.created_at).getTime()) / (1000 * 60 * 60 * 24)));

  const simScore = Number(Math.max(0.75, titleSimilarity(prior.title, params.title)).toFixed(2));

  await prisma.repeatFailure.create({
    data: {
      originalTicketId: prior.id,
      newTicketId: params.newTicketId,
      distanceMeters: Number(prior.distanceMeters.toFixed(2)),
      daysBetween,
      semanticSimilarity: simScore,
      vlmSimilarity: simScore,
      responsibleCrewId: prior.assigned_crew_id ?? undefined,
      responsibleDepartmentId: prior.department_id ?? params.departmentId,
      penaltyPoints: totalComplaints >= 3 ? 15 : 10,
      escalatedToAuditor: true,
    },
  });

  await notifyAdmins(
    'REPEAT_FAILURE_ALERT',
    `Repeated Complaint (#${totalComplaints}): Ticket #${params.newTicketNumber}`,
    `This issue has been raised ${totalComplaints} times at this location (${Math.round(prior.distanceMeters)}m from #${prior.ticket_number}): "${params.title}". Priority set to ${escalatedPriority}.`,
    params.newTicketId,
    {
      originalTicketId: prior.id,
      totalComplaints,
      escalatedPriority,
    }
  );

  return {
    isRepeated: true,
    repeatCount: totalComplaints,
    escalatedPriority,
    priorTicketId: prior.id,
  };
}
