"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeNotifications = initializeNotifications;
exports.sendSMS = sendSMS;
exports.sendWhatsApp = sendWhatsApp;
exports.sendEmail = sendEmail;
exports.sendPushNotification = sendPushNotification;
exports.createInAppNotification = createInAppNotification;
exports.notifyTicketStakeholders = notifyTicketStakeholders;
const config_1 = require("../config");
const twilio_1 = __importDefault(require("twilio"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const web_push_1 = __importDefault(require("web-push"));
const prisma_1 = __importDefault(require("../lib/prisma"));
const env = (0, config_1.getEnv)();
let twilioClient = null;
let emailTransporter = null;
function initializeNotifications() {
    if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
        twilioClient = (0, twilio_1.default)(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
    }
    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
        emailTransporter = nodemailer_1.default.createTransport({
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
        web_push_1.default.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    }
}
async function sendSMS(to, body) {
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
    }
    catch (error) {
        console.error('SMS send error:', error);
        return false;
    }
}
async function sendWhatsApp(to, body, mediaUrl) {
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
    }
    catch (error) {
        console.error('WhatsApp send error:', error);
        return false;
    }
}
async function sendEmail(to, subject, html, text) {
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
    }
    catch (error) {
        console.error('Email send error:', error);
        return false;
    }
}
async function sendPushNotification(userId, title, body, data) {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
        console.log('[MOCK Push]', { userId, title, body, data });
        return true;
    }
    try {
        const subscriptions = await prisma_1.default.pushSubscription.findMany({
            where: { userId },
        });
        if (subscriptions.length === 0)
            return false;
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
        const results = await Promise.allSettled(subscriptions.map(sub => web_push_1.default.sendNotification({
            endpoint: sub.endpoint,
            keys: {
                p256dh: sub.p256dhKey,
                auth: sub.authKey,
            },
        }, payload)));
        const failed = results.filter(r => r.status === 'rejected').length;
        if (failed === subscriptions.length)
            return false;
        for (const [i, result] of results.entries()) {
            if (result.status === 'rejected' && result.reason?.statusCode === 410) {
                await prisma_1.default.pushSubscription.delete({ where: { id: subscriptions[i].id } });
            }
        }
        return true;
    }
    catch (error) {
        console.error('Push notification error:', error);
        return false;
    }
}
async function createInAppNotification(userId, type, title, body, ticketId, channels = ['IN_APP'], payload = {}) {
    return prisma_1.default.notification.create({
        data: {
            userId,
            ticketId,
            type,
            title,
            body,
            channels: channels,
            payload,
        },
    });
}
async function notifyTicketStakeholders(ticketId, type, title, body, channels = ['SMS', 'WHATSAPP', 'EMAIL', 'PUSH', 'IN_APP'], payload = {}) {
    const ticket = await prisma_1.default.ticket.findUnique({
        where: { id: ticketId },
        include: {
            reporters: { include: { user: true } },
            assignedCrew: true,
            assignedSupervisor: true,
            createdBy: true,
        },
    });
    if (!ticket)
        return;
    const userIds = new Set();
    for (const reporter of ticket.reporters) {
        userIds.add(reporter.userId);
    }
    if (ticket.assignedCrewId)
        userIds.add(ticket.assignedCrewId);
    if (ticket.assignedSupervisorId)
        userIds.add(ticket.assignedSupervisorId);
    userIds.add(ticket.createdById);
    const users = await prisma_1.default.user.findMany({
        where: { id: { in: Array.from(userIds) } },
    });
    const results = await Promise.allSettled(users.map(async (user) => {
        const userChannels = channels.filter(c => {
            if (c === 'SMS' || c === 'WHATSAPP')
                return !!user.phone;
            if (c === 'EMAIL')
                return !!user.email;
            if (c === 'PUSH')
                return true;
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
    }));
    return results;
}
//# sourceMappingURL=notifications.js.map