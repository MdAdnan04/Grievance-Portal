export declare function initializeNotifications(): void;
export declare function sendSMS(to: string, body: string): Promise<boolean>;
export declare function sendWhatsApp(to: string, body: string, mediaUrl?: string): Promise<boolean>;
export declare function sendEmail(to: string, subject: string, html: string, text?: string): Promise<boolean>;
export declare function sendPushNotification(userId: string, title: string, body: string, data?: Record<string, any>): Promise<boolean>;
export declare function createInAppNotification(userId: string, type: string, title: string, body: string, ticketId?: string, channels?: string[], payload?: Record<string, any>): Promise<{
    type: string;
    userId: string;
    id: string;
    createdAt: Date;
    ticketId: string | null;
    title: string;
    body: string | null;
    channels: import(".prisma/client").$Enums.NotificationChannel[];
    payload: import("@prisma/client/runtime/library").JsonValue;
    sentAt: Date | null;
    readAt: Date | null;
}>;
export declare function notifyTicketStakeholders(ticketId: string, type: string, title: string, body: string, channels?: string[], payload?: Record<string, any>): Promise<PromiseSettledResult<void>[] | undefined>;
//# sourceMappingURL=notifications.d.ts.map