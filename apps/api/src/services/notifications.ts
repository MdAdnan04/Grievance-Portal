import { getEnv } from '../config';
import twilio from 'twilio';
import nodemailer from 'nodemailer';
import webpush from 'web-push';
import prisma from '../lib/prisma';

const env = getEnv();

let twilioClient: twilio.Twilio | null = null;
let emailTransporter: nodemailer.Transporter | null = null;

export function initializeNotifications() {
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    twilioClient = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  }
  
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    emailTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
      env.VAPID_SUBJECT,
      env.VAPID_PUBLIC_KEY,
      env.VAPID_PRIVATE_KEY
    );
  }
}

export async function sendSMS(to: string, body: string): Promise<boolean> {
  if (!twilioClient || !env.TWILIO_PHONE_NUMBER) {
    console.log('[MOCK SMS]', { to, body });
    return true;
  }
  
  try {
    await twilioClient.messages.create({
      body,
      from: env.TWILIO_PHONE_NUMBER,
      to,
    });
    return true;
  } catch (error) {
    console.error('SMS send error:', error);
    return false;
  }
}

export async function sendWhatsApp(to: string, body: string, mediaUrl?: string): Promise<boolean> {
  if (!twilioClient || !env.TWILIO_WHATSAPP_NUMBER) {
    console.log('[MOCK WhatsApp]', { to, body, mediaUrl });
    return true;
  }
  
  try {
    await twilioClient.messages.create({
      body,
      from: `whatsapp:${env.TWILIO_WHATSAPP_NUMBER}`,
      to: `whatsapp:${to}`,
      mediaUrl: mediaUrl ? [mediaUrl] : undefined,
    });
    return true;
  } catch (error) {
    console.error('WhatsApp send error:', error);
    return false;
  }
}

export async function sendEmail(to: string, subject: string, html: string, text?: string): Promise<boolean> {
  if (!emailTransporter || !env.SMTP_FROM) {
    console.log('[MOCK Email]', { to, subject, html });
    return true;
  }
  
  try {
    await emailTransporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      html,
      text: text || html.replace(/<[^>]*>/g, ''),
    });
    return true;
  } catch (error) {
    console.error('Email send error:', error);
    return false;
  }
}

export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data?: Record<string, any>
): Promise<boolean> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.log('[MOCK Push]', { userId, title, body, data });
    return true;
  }
  
  try {
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId },
    });
    
    if (subscriptions.length === 0) return false;
    
    const payload = JSON.stringify({
      title,
      body,
      icon: '/icon-192.png',
      badge: '/badge-72.png',
      data: data || {},
      actions: [
        { action: 'view', title: 'View' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    });
    
    const results = await Promise.allSettled(
      subscriptions.map(sub => 
        webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dhKey,
              auth: sub.authKey,
            },
          },
          payload
        )
      )
    );
    
    const failed = results.filter(r => r.status === 'rejected').length;
    if (failed === subscriptions.length) return false;
    
    for (const [i, result] of results.entries()) {
      if (result.status === 'rejected' && result.reason?.statusCode === 410) {
        await prisma.pushSubscription.delete({ where: { id: subscriptions[i].id } });
      }
    }
    
    return true;
  } catch (error) {
    console.error('Push notification error:', error);
    return false;
  }
}

export async function createInAppNotification(
  userId: string,
  type: string,
  title: string,
  body: string,
  ticketId?: string,
  channels: string[] = ['IN_APP'],
  payload: Record<string, any> = {}
) {
  return prisma.notification.create({
    data: {
      userId,
      ticketId,
      type,
      title,
      body,
      channels: channels as any,
      payload,
    },
  });
}

export async function notifyAdmins(
  type: string,
  title: string,
  body: string,
  ticketId?: string,
  payload: Record<string, any> = {}
) {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
  });

  await Promise.all(
    admins.map((admin) =>
      createInAppNotification(admin.id, type, title, body, ticketId, ['IN_APP'], payload)
    )
  );
}

export async function notifyTicketStakeholders(
  ticketId: string,
  type: string,
  title: string,
  body: string,
  channels: string[] = ['SMS', 'WHATSAPP', 'EMAIL', 'PUSH', 'IN_APP'],
  payload: Record<string, any> = {}
) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      reporters: { include: { user: true } },
      assignedCrew: true,
      assignedSupervisor: true,
      createdBy: true,
    },
  });
  
  if (!ticket) return;
  
  const userIds = new Set<string>();
  
  for (const reporter of ticket.reporters) {
    userIds.add(reporter.userId);
  }
  if (ticket.assignedCrewId) userIds.add(ticket.assignedCrewId);
  if (ticket.assignedSupervisorId) userIds.add(ticket.assignedSupervisorId);
  userIds.add(ticket.createdById);
  
  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) } },
  });
  
  const results = await Promise.allSettled(
    users.map(async (user) => {
      const userChannels = channels.filter(c => {
        if (c === 'SMS' || c === 'WHATSAPP') return !!user.phone;
        if (c === 'EMAIL') return !!user.email;
        if (c === 'PUSH') return true;
        return true;
      });
      
      await createInAppNotification(user.id, type, title, body, ticketId, userChannels, payload);
      
      if (userChannels.includes('SMS') && user.phone) {
        await sendSMS(user.phone, `${title}: ${body}`);
      }
      if (userChannels.includes('WHATSAPP') && user.phone) {
        await sendWhatsApp(user.phone, `${title}: ${body}`);
      }
      if (userChannels.includes('EMAIL') && user.email) {
        await sendEmail(user.email, title, `<p>${body}</p>`);
      }
      if (userChannels.includes('PUSH')) {
        await sendPushNotification(user.id, title, body, payload);
      }
    })
  );
  
  return results;
}

