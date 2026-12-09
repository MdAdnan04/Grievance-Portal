import { z } from 'zod';
export declare const phoneSchema: z.ZodString;
export declare const coordinatesSchema: z.ZodObject<{
    latitude: z.ZodNumber;
    longitude: z.ZodNumber;
    accuracy: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    latitude: number;
    longitude: number;
    accuracy?: number | undefined;
}, {
    latitude: number;
    longitude: number;
    accuracy?: number | undefined;
}>;
export declare const createTicketSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    location: z.ZodObject<{
        latitude: z.ZodNumber;
        longitude: z.ZodNumber;
        accuracy: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    }, {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    }>;
    address: z.ZodOptional<z.ZodString>;
    mediaIds: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    title: string;
    location: {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    };
    description?: string | undefined;
    address?: string | undefined;
    mediaIds?: string[] | undefined;
}, {
    title: string;
    location: {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    };
    description?: string | undefined;
    address?: string | undefined;
    mediaIds?: string[] | undefined;
}>;
export declare const updateTicketSchema: z.ZodObject<{
    title: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
    status: z.ZodOptional<z.ZodEnum<["SUBMITTED", "ROUTED", "TRIAGE_QUEUE", "ASSIGNED", "IN_PROGRESS", "PENDING_FIELD_PROOF", "PENDING_CITIZEN_VERIFICATION", "DISPUTED", "CLOSED", "CANCELLED"]>>;
    priority: z.ZodOptional<z.ZodEnum<["LOW", "STANDARD", "HIGH", "CRITICAL"]>>;
    departmentId: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodOptional<z.ZodString>;
    assignedCrewId: z.ZodOptional<z.ZodString>;
    assignedSupervisorId: z.ZodOptional<z.ZodString>;
    cancellationReason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    status?: "SUBMITTED" | "ROUTED" | "TRIAGE_QUEUE" | "ASSIGNED" | "IN_PROGRESS" | "PENDING_FIELD_PROOF" | "PENDING_CITIZEN_VERIFICATION" | "DISPUTED" | "CLOSED" | "CANCELLED" | undefined;
    departmentId?: string | undefined;
    priority?: "LOW" | "STANDARD" | "HIGH" | "CRITICAL" | undefined;
    title?: string | undefined;
    description?: string | undefined;
    categoryId?: string | undefined;
    assignedCrewId?: string | undefined;
    assignedSupervisorId?: string | undefined;
    cancellationReason?: string | undefined;
}, {
    status?: "SUBMITTED" | "ROUTED" | "TRIAGE_QUEUE" | "ASSIGNED" | "IN_PROGRESS" | "PENDING_FIELD_PROOF" | "PENDING_CITIZEN_VERIFICATION" | "DISPUTED" | "CLOSED" | "CANCELLED" | undefined;
    departmentId?: string | undefined;
    priority?: "LOW" | "STANDARD" | "HIGH" | "CRITICAL" | undefined;
    title?: string | undefined;
    description?: string | undefined;
    categoryId?: string | undefined;
    assignedCrewId?: string | undefined;
    assignedSupervisorId?: string | undefined;
    cancellationReason?: string | undefined;
}>;
export declare const ticketQuerySchema: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    status: z.ZodOptional<z.ZodString>;
    priority: z.ZodOptional<z.ZodString>;
    departmentId: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodOptional<z.ZodString>;
    assignedCrewId: z.ZodOptional<z.ZodString>;
    fromDate: z.ZodOptional<z.ZodString>;
    toDate: z.ZodOptional<z.ZodString>;
    latitude: z.ZodOptional<z.ZodNumber>;
    longitude: z.ZodOptional<z.ZodNumber>;
    radius: z.ZodOptional<z.ZodNumber>;
    search: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    page: number;
    limit: number;
    status?: string | undefined;
    search?: string | undefined;
    departmentId?: string | undefined;
    priority?: string | undefined;
    categoryId?: string | undefined;
    assignedCrewId?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    fromDate?: string | undefined;
    toDate?: string | undefined;
    radius?: number | undefined;
}, {
    status?: string | undefined;
    search?: string | undefined;
    departmentId?: string | undefined;
    priority?: string | undefined;
    categoryId?: string | undefined;
    assignedCrewId?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    page?: number | undefined;
    limit?: number | undefined;
    fromDate?: string | undefined;
    toDate?: string | undefined;
    radius?: number | undefined;
}>;
export declare const citizenVerificationSchema: z.ZodObject<{
    vote: z.ZodEnum<["approve", "dispute"]>;
    reason: z.ZodOptional<z.ZodString>;
    disputeMediaId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    vote: "approve" | "dispute";
    reason?: string | undefined;
    disputeMediaId?: string | undefined;
}, {
    vote: "approve" | "dispute";
    reason?: string | undefined;
    disputeMediaId?: string | undefined;
}>;
export declare const fieldProofSchema: z.ZodObject<{
    ticketId: z.ZodString;
    mediaId: z.ZodString;
    location: z.ZodObject<{
        latitude: z.ZodNumber;
        longitude: z.ZodNumber;
        accuracy: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    }, {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    }>;
    capturedAt: z.ZodString;
    deviceInfo: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>;
    offlineQueueId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    ticketId: string;
    location: {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    };
    mediaId: string;
    capturedAt: string;
    deviceInfo?: Record<string, any> | undefined;
    offlineQueueId?: string | undefined;
}, {
    ticketId: string;
    location: {
        latitude: number;
        longitude: number;
        accuracy?: number | undefined;
    };
    mediaId: string;
    capturedAt: string;
    deviceInfo?: Record<string, any> | undefined;
    offlineQueueId?: string | undefined;
}>;
export declare const userSchema: z.ZodObject<{
    phone: z.ZodString;
    email: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    role: z.ZodOptional<z.ZodEnum<["CITIZEN", "FIELD_CREW", "DEPT_SUPERVISOR", "DEPT_HEAD", "CITY_AUDITOR", "ADMIN"]>>;
}, "strip", z.ZodTypeAny, {
    phone: string;
    name: string;
    role?: "CITIZEN" | "FIELD_CREW" | "DEPT_SUPERVISOR" | "DEPT_HEAD" | "CITY_AUDITOR" | "ADMIN" | undefined;
    email?: string | undefined;
}, {
    phone: string;
    name: string;
    role?: "CITIZEN" | "FIELD_CREW" | "DEPT_SUPERVISOR" | "DEPT_HEAD" | "CITY_AUDITOR" | "ADMIN" | undefined;
    email?: string | undefined;
}>;
export declare const otpSchema: z.ZodObject<{
    phone: z.ZodString;
    code: z.ZodString;
    purpose: z.ZodDefault<z.ZodEnum<["login", "register", "verify"]>>;
}, "strip", z.ZodTypeAny, {
    code: string;
    phone: string;
    purpose: "verify" | "login" | "register";
}, {
    code: string;
    phone: string;
    purpose?: "verify" | "login" | "register" | undefined;
}>;
export declare const departmentSchema: z.ZodObject<{
    slug: z.ZodString;
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    contactEmail: z.ZodOptional<z.ZodString>;
    contactPhone: z.ZodOptional<z.ZodString>;
    wardPolygon: z.ZodOptional<z.ZodAny>;
    zonePolygon: z.ZodOptional<z.ZodAny>;
    assetPolygons: z.ZodDefault<z.ZodArray<z.ZodAny, "many">>;
    slaConfig: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodNumber>>;
}, "strip", z.ZodTypeAny, {
    name: string;
    slug: string;
    assetPolygons: any[];
    slaConfig: Record<string, number>;
    description?: string | undefined;
    contactEmail?: string | undefined;
    contactPhone?: string | undefined;
    wardPolygon?: any;
    zonePolygon?: any;
}, {
    name: string;
    slug: string;
    description?: string | undefined;
    contactEmail?: string | undefined;
    contactPhone?: string | undefined;
    wardPolygon?: any;
    zonePolygon?: any;
    assetPolygons?: any[] | undefined;
    slaConfig?: Record<string, number> | undefined;
}>;
export declare const categorySchema: z.ZodObject<{
    departmentId: z.ZodString;
    slug: z.ZodString;
    name: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    icon: z.ZodOptional<z.ZodString>;
    slaHours: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodNumber>>;
    requiresFieldProof: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    name: string;
    departmentId: string;
    slug: string;
    slaHours: Record<string, number>;
    requiresFieldProof: boolean;
    description?: string | undefined;
    icon?: string | undefined;
}, {
    name: string;
    departmentId: string;
    slug: string;
    description?: string | undefined;
    icon?: string | undefined;
    slaHours?: Record<string, number> | undefined;
    requiresFieldProof?: boolean | undefined;
}>;
export declare const slaPolicySchema: z.ZodObject<{
    categoryId: z.ZodString;
    priority: z.ZodEnum<["LOW", "STANDARD", "HIGH", "CRITICAL"]>;
    responseHours: z.ZodNumber;
    resolutionHours: z.ZodNumber;
    l1EscalationHours: z.ZodOptional<z.ZodNumber>;
    l2EscalationHours: z.ZodOptional<z.ZodNumber>;
    l3EscalationHours: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    priority: "LOW" | "STANDARD" | "HIGH" | "CRITICAL";
    categoryId: string;
    responseHours: number;
    resolutionHours: number;
    l1EscalationHours?: number | undefined;
    l2EscalationHours?: number | undefined;
    l3EscalationHours?: number | undefined;
}, {
    priority: "LOW" | "STANDARD" | "HIGH" | "CRITICAL";
    categoryId: string;
    responseHours: number;
    resolutionHours: number;
    l1EscalationHours?: number | undefined;
    l2EscalationHours?: number | undefined;
    l3EscalationHours?: number | undefined;
}>;
export declare const pushSubscriptionSchema: z.ZodObject<{
    endpoint: z.ZodString;
    p256dhKey: z.ZodString;
    authKey: z.ZodString;
    userAgent: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    endpoint: string;
    p256dhKey: string;
    authKey: string;
    userAgent?: string | undefined;
}, {
    endpoint: string;
    p256dhKey: string;
    authKey: string;
    userAgent?: string | undefined;
}>;
export declare const notificationSchema: z.ZodObject<{
    userId: z.ZodString;
    ticketId: z.ZodOptional<z.ZodString>;
    type: z.ZodString;
    title: z.ZodString;
    body: z.ZodOptional<z.ZodString>;
    channels: z.ZodDefault<z.ZodArray<z.ZodEnum<["SMS", "WHATSAPP", "EMAIL", "PUSH", "IN_APP"]>, "many">>;
    payload: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodAny>>;
}, "strip", z.ZodTypeAny, {
    type: string;
    userId: string;
    title: string;
    channels: ("IN_APP" | "SMS" | "WHATSAPP" | "EMAIL" | "PUSH")[];
    payload: Record<string, any>;
    ticketId?: string | undefined;
    body?: string | undefined;
}, {
    type: string;
    userId: string;
    title: string;
    ticketId?: string | undefined;
    body?: string | undefined;
    channels?: ("IN_APP" | "SMS" | "WHATSAPP" | "EMAIL" | "PUSH")[] | undefined;
    payload?: Record<string, any> | undefined;
}>;
//# sourceMappingURL=validators.d.ts.map