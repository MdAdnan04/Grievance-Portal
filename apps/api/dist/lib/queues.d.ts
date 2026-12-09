import { Queue, QueueEvents, Worker } from 'bullmq';
export declare const queues: {
    ticketProcessing: Queue<any, any, string, any, any, string>;
    aiClassification: Queue<any, any, string, any, any, string>;
    slaMonitoring: Queue<any, any, string, any, any, string>;
    notifications: Queue<any, any, string, any, any, string>;
    fieldProofVerification: Queue<any, any, string, any, any, string>;
    repeatFailureDetection: Queue<any, any, string, any, any, string>;
    offlineSync: Queue<any, any, string, any, any, string>;
    mediaProcessing: Queue<any, any, string, any, any, string>;
};
export declare const queueEvents: {
    ticketProcessing: QueueEvents;
    aiClassification: QueueEvents;
    slaMonitoring: QueueEvents;
    notifications: QueueEvents;
    fieldProofVerification: QueueEvents;
    repeatFailureDetection: QueueEvents;
    offlineSync: QueueEvents;
    mediaProcessing: QueueEvents;
};
export declare function addJob<T>(queueName: keyof typeof queues, name: string, data: T, options?: {
    delay?: number;
    priority?: number;
}): Promise<import("bullmq").Job<any, any, string>>;
export declare function closeQueues(): Promise<void>;
export { Worker };
//# sourceMappingURL=queues.d.ts.map