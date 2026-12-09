import prisma from '../lib/prisma';
import { addJob } from '../lib/queues';
import { notifyTicketStakeholders } from './notifications';
import { Prisma } from '@prisma/client';

export async function checkSlaBreaches(): Promise<void> {
  const now = new Date();
  
  const breachedTickets = await prisma.ticket.findMany({
    where: {
      slaDueAt: { lt: now },
      status: { notIn: ['CLOSED', 'CANCELLED'] },
      slaBreachLevel: { not: 'L3' },
    },
    include: {
      category: true,
      department: true,
      assignedCrew: true,
      assignedSupervisor: true,
      reporters: { include: { user: true } },
    },
  });
  
  for (const ticket of breachedTickets) {
    await escalateSlaBreach(ticket);
  }
}

async function escalateSlaBreach(ticket: any): Promise<void> {
  const currentLevel = ticket.slaBreachLevel;
  let nextLevel: 'L1' | 'L2' | 'L3' = 'L1';
  const notifyUsers: string[] = [];
  
  if (currentLevel === 'L1') {
    nextLevel = 'L2';
    if (ticket.assignedSupervisorId) notifyUsers.push(ticket.assignedSupervisorId);
    const deptHead = await prisma.user.findFirst({
      where: { role: 'DEPT_HEAD', departmentId: ticket.departmentId, isActive: true },
    });
    if (deptHead) notifyUsers.push(deptHead.id);
  } else if (currentLevel === 'L2') {
    nextLevel = 'L3';
    const auditors = await prisma.user.findMany({
      where: { role: 'CITY_AUDITOR', isActive: true },
    });
    notifyUsers.push(...auditors.map(a => a.id));
  } else {
    return;
  }
  
  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticket.id },
      data: { slaBreachLevel: nextLevel },
    });
    
    await tx.slaBreach.create({
      data: {
        ticketId: ticket.id,
        tier: nextLevel,
        notifiedUsers: notifyUsers,
      },
    });
  });
  
  const title = `SLA Breach Escalation - ${nextLevel}`;
  const body = `Ticket ${ticket.ticketNumber} (${ticket.title}) has breached its SLA. Escalated to ${nextLevel}.`;
  
  await notifyTicketStakeholders(ticket.id, 'SLA_BREACH', title, body, ['PUSH', 'IN_APP', 'EMAIL'], {
    ticketId: ticket.id,
    breachLevel: nextLevel,
  });
  
  for (const userId of notifyUsers) {
    await prisma.notification.create({
      data: {
        userId,
        ticketId: ticket.id,
        type: 'SLA_BREACH_ESCALATION',
        title,
        body,
        channels: ['PUSH', 'IN_APP', 'EMAIL'],
        payload: { ticketId: ticket.id, breachLevel: nextLevel },
      },
    });
  }
}

export async function scheduleSlaCheck(ticketId: string): Promise<void> {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { slaDueAt: true, status: true },
  });
  
  if (!ticket || !ticket.slaDueAt || ticket.status === 'CLOSED' || ticket.status === 'CANCELLED') {
    return;
  }
  
  const delay = ticket.slaDueAt.getTime() - Date.now();
  if (delay > 0) {
    await addJob('slaMonitoring', 'check-ticket-sla', { ticketId }, { delay });
  }
}

export async function pauseSlaClock(ticketId: string): Promise<void> {
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { slaPausedAt: new Date() },
  });
}

export async function resumeSlaClock(ticketId: string): Promise<void> {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { slaPausedAt: true, slaDueAt: true },
  });
  
  if (!ticket || !ticket.slaPausedAt || !ticket.slaDueAt) return;
  
  const pausedDuration = Date.now() - ticket.slaPausedAt.getTime();
  const newDueDate = new Date(ticket.slaDueAt.getTime() + pausedDuration);
  
  await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      slaPausedAt: null,
      slaDueAt: newDueDate,
    },
  });
  
  await scheduleSlaCheck(ticketId);
}

export async function getDepartmentScore(departmentId: string, periodStart: Date, periodEnd: Date) {
  const tickets = await prisma.ticket.findMany({
    where: {
      departmentId,
      createdAt: { gte: periodStart, lte: periodEnd },
    },
  });
  
  const closedTickets = tickets.filter(t => t.status === 'CLOSED');
  const slaBreaches = await prisma.slaBreach.count({
    where: {
      ticket: { departmentId },
      breachedAt: { gte: periodStart, lte: periodEnd },
    },
  });
  
  const repeatFailures = await prisma.repeatFailure.count({
    where: {
      responsibleDepartmentId: departmentId,
      createdAt: { gte: periodStart, lte: periodEnd },
    },
  });
  
  const totalTickets = tickets.length;
  const slaComplianceRate = totalTickets > 0 
    ? ((totalTickets - slaBreaches) / totalTickets) * 100 
    : 100;
  
  const avgResolutionHours = closedTickets.length > 0
    ? closedTickets.reduce((sum, t) => {
        if (t.closedAt) return sum + (t.closedAt.getTime() - t.createdAt.getTime()) / (1000 * 60 * 60);
        return sum;
      }, 0) / closedTickets.length
    : 0;
  
  return {
    totalTickets,
    slaComplianceRate: Math.round(slaComplianceRate * 100) / 100,
    avgResolutionTimeHours: Math.round(avgResolutionHours * 100) / 100,
    repeatFailureCount: repeatFailures,
    repeatFailurePenalty: repeatFailures * 5,
  };
}

export async function updateDepartmentScores(): Promise<void> {
  const departments = await prisma.department.findMany({ where: { isActive: true } });
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  
  for (const dept of departments) {
    const score = await getDepartmentScore(dept.id, periodStart, periodEnd);
    
    await prisma.departmentScore.upsert({
      where: {
        departmentId_periodStart_periodEnd: {
          departmentId: dept.id,
          periodStart,
          periodEnd,
        },
      },
      update: score,
      create: {
        departmentId: dept.id,
        periodStart,
        periodEnd,
        ...score,
      },
    });
  }
}

