import { describe, it, expect, vi, beforeEach } from 'vitest';
import prisma from '../lib/prisma';
import { addJob } from '../lib/queues';
import { pauseSlaClock, resumeSlaClock, scheduleSlaCheck, checkSlaBreaches } from './sla';

vi.mock('../config', () => ({
  getEnv: vi.fn(() => ({
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_ACCESS_KEY: 'minioadmin',
    S3_SECRET_KEY: 'minioadmin',
    S3_BUCKET_MEDIA: 'media',
    S3_BUCKET_THUMBNAILS: 'thumbnails',
    JWT_SECRET: 'test-secret',
    JWT_EXPIRES_IN: '1h',
    JWT_REFRESH_EXPIRES_IN: '7d',
    NODE_ENV: 'test',
    REDIS_URL: 'redis://localhost:6379',
    GEMINI_API_KEY: 'test-key',
  })),
}));

vi.mock('../lib/prisma', () => ({
  default: {
    ticket: {
      update: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    slaBreach: {
      count: vi.fn(),
    },
    notification: {
      create: vi.fn(),
    },
    user: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (callback: any) => callback(prisma)),
  },
}));

vi.mock('../lib/queues', () => ({
  addJob: vi.fn(),
}));

const mockPrisma = prisma as any;
const mockAddJob = addJob as any;

describe('SLA services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('pauseSlaClock', () => {
    it('sets slaPausedAt to current time', async () => {
      mockPrisma.ticket.update.mockResolvedValueOnce({} as any);

      await pauseSlaClock('ticket-1');

      expect(mockPrisma.ticket.update).toHaveBeenCalledWith({
        where: { id: 'ticket-1' },
        data: { slaPausedAt: expect.any(Date) },
      });
    });
  });

  describe('resumeSlaClock', () => {
    it('extends slaDueAt by paused duration', async () => {
      const pausedAt = new Date(Date.now() - 3600000); // 1 hour ago
      const dueAt = new Date(Date.now() + 7200000); // 2 hours from now

      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        slaPausedAt: pausedAt,
        slaDueAt: dueAt,
      } as any);
      mockPrisma.ticket.update.mockResolvedValueOnce({} as any);

      await resumeSlaClock('ticket-1');

      expect(mockPrisma.ticket.update).toHaveBeenCalledWith({
        where: { id: 'ticket-1' },
        data: {
          slaPausedAt: null,
          slaDueAt: expect.any(Date),
        },
      });
      // slaDueAt should be extended by ~1 hour
      const updateCall = mockPrisma.ticket.update.mock.calls[0][0].data;
      const newDueDate = updateCall.slaDueAt as Date;
      expect(newDueDate.getTime()).toBeGreaterThan(dueAt.getTime());
    });

    it('returns early when no slaPausedAt', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        slaPausedAt: null,
        slaDueAt: new Date(),
      } as any);

      await resumeSlaClock('ticket-1');

      expect(mockPrisma.ticket.update).not.toHaveBeenCalled();
    });

    it('returns early when ticket not found', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce(null);

      await resumeSlaClock('missing');

      expect(mockPrisma.ticket.update).not.toHaveBeenCalled();
    });
  });

  describe('scheduleSlaCheck', () => {
    it('schedules a job when ticket has future slaDueAt', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        slaDueAt: new Date(Date.now() + 3600000),
        status: 'SUBMITTED',
      } as any);
      mockAddJob.mockResolvedValueOnce({} as any);

      await scheduleSlaCheck('ticket-1');

      expect(mockAddJob).toHaveBeenCalledWith(
        'slaMonitoring',
        'check-ticket-sla',
        { ticketId: 'ticket-1' },
        { delay: expect.any(Number) }
      );
    });

    it('does not schedule when ticket is closed', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        slaDueAt: new Date(Date.now() + 3600000),
        status: 'CLOSED',
      } as any);

      await scheduleSlaCheck('ticket-1');

      expect(mockAddJob).not.toHaveBeenCalled();
    });

    it('does not schedule when slaDueAt is in the past', async () => {
      mockPrisma.ticket.findUnique.mockResolvedValueOnce({
        slaDueAt: new Date(Date.now() - 3600000),
        status: 'SUBMITTED',
      } as any);

      await scheduleSlaCheck('ticket-1');

      expect(mockAddJob).not.toHaveBeenCalled();
    });
  });

  describe('checkSlaBreaches', () => {
    it('escalates breached tickets', async () => {
      mockPrisma.ticket.findMany.mockResolvedValueOnce([
        {
          id: 'ticket-1',
          slaBreachLevel: 'L1',
          departmentId: 'dept-1',
          assignedSupervisorId: 'sup-1',
          reporters: [{ user: { id: 'user-1' } }],
        },
      ] as any);
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'dept-head-1' } as any);
      mockPrisma.$transaction.mockResolvedValueOnce({} as any);

      await checkSlaBreaches();

      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it('does nothing when no breaches', async () => {
      mockPrisma.ticket.findMany.mockResolvedValueOnce([]);

      await checkSlaBreaches();

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
