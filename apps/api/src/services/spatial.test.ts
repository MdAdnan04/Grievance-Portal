import { describe, it, expect, vi, beforeEach } from 'vitest';
import prisma from '../lib/prisma';
import {
  checkGeofence,
  findNearbyTickets,
  mergeTickets,
  findDepartmentByLocation,
} from './spatial';

vi.mock('../lib/prisma', () => ({
  default: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(async (callback: any) => {
      const tx = {
        ticket: {
          findUnique: vi.fn(),
          update: vi.fn(),
        },
        ticketReporter: {
          create: vi.fn(),
        },
        media: {
          findMany: vi.fn(),
          updateMany: vi.fn(),
        },
        fieldProof: {
          updateMany: vi.fn(),
        },
        citizenVerification: {
          updateMany: vi.fn(),
        },
        notification: {
          updateMany: vi.fn(),
        },
      };
      return callback(tx);
    }),
    ticket: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    ticketReporter: {
      create: vi.fn(),
    },
    repeatFailure: {
      updateMany: vi.fn(),
    },
  },
}));

const mockPrisma = prisma as any;

describe('spatial services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('checkGeofence - 50m threshold', () => {
    it('returns withinGeofence true when distance <= 50m', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        location: { type: 'Point', coordinates: [-74.0, 40.7] },
      } as any);
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ distance: 25 }] as any);

      const result = await checkGeofence('ticket-1', 40.71, -73.99);

      expect(result.withinGeofence).toBe(true);
      expect(result.distanceMeters).toBe(25);
    });

    it('returns withinGeofence false when distance > 50m', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        location: { type: 'Point', coordinates: [-74.0, 40.7] },
      } as any);
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ distance: 75 }] as any);

      const result = await checkGeofence('ticket-1', 40.71, -73.99);

      expect(result.withinGeofence).toBe(false);
      expect(result.distanceMeters).toBe(75);
    });

    it('throws when ticket not found', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce(null);

      await expect(checkGeofence('missing', 40.71, -73.99)).rejects.toThrow(
        'Ticket not found'
      );
    });
  });

  describe('findNearbyTickets - 30m merge radius', () => {
    it('returns tickets within 30m with high similarity', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          ticketId: 'ticket-2',
          ticketNumber: 'TK-002',
          distanceMeters: 15,
          semanticSimilarity: 0.85,
          status: 'SUBMITTED',
        },
      ] as any);

      const result = await findNearbyTickets(40.71, -73.99, [0.1, 0.2, 0.3]);

      expect(result).toHaveLength(1);
      expect(result[0].distanceMeters).toBe(15);
      expect(result[0].semanticSimilarity).toBe(0.85);
    });

    it('excludes the specified ticket id', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([] as any);

      await findNearbyTickets(40.71, -73.99, [0.1, 0.2, 0.3], 'ticket-1');

      expect(mockPrisma.$queryRaw).toHaveBeenCalled();
    });
  });

  describe('mergeTickets', () => {
    it('merges reporters and updates repeat failures', async () => {
      const mockTx = {
        ticket: {
          findUnique: vi.fn()
            .mockResolvedValueOnce({ ticketNumber: 'TK-001' } as any)
            .mockResolvedValueOnce({} as any),
          update: vi.fn().mockResolvedValueOnce({} as any),
        },
        ticketReporter: {
          create: vi.fn().mockResolvedValueOnce({} as any),
        },
        media: {
          findMany: vi.fn().mockResolvedValueOnce([]),
          updateMany: vi.fn().mockResolvedValueOnce({} as any),
        },
        fieldProof: {
          updateMany: vi.fn().mockResolvedValueOnce({} as any),
        },
        citizenVerification: {
          updateMany: vi.fn().mockResolvedValueOnce({} as any),
        },
        repeatFailure: {
          updateMany: vi.fn().mockResolvedValueOnce({} as any),
        },
        notification: {
          updateMany: vi.fn().mockResolvedValueOnce({} as any),
        },
      };
      mockPrisma.$transaction.mockImplementationOnce(async (callback: any) => callback(mockTx));
      mockPrisma.repeatFailure.updateMany.mockResolvedValueOnce({} as any);

      await mergeTickets('canonical-1', 'new-1', 'user-1');

      expect(mockTx.ticketReporter.create).toHaveBeenCalledWith({
        data: { ticketId: 'canonical-1', userId: 'user-1', isOriginalReporter: false },
      });
      expect(mockTx.ticket.update).toHaveBeenCalledWith({
        where: { id: 'canonical-1' },
        data: { reportCount: { increment: 1 } },
      });
    });
  });

  describe('findDepartmentByLocation', () => {
    it('returns department within polygon', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { departmentId: 'dept-1', slug: 'public-works', name: 'Public Works', confidence: 0.9 },
      ] as any);

      const result = await findDepartmentByLocation(40.71, -73.99);

      expect(result).not.toBeNull();
      expect(result?.departmentId).toBe('dept-1');
      expect(result?.slug).toBe('public-works');
    });

    it('returns null when no department contains location', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([] as any);

      const result = await findDepartmentByLocation(40.71, -73.99);

      expect(result).toBeNull();
    });
  });
});
