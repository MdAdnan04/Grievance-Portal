"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Worker = exports.queueEvents = exports.queues = void 0;
exports.addJob = addJob;
exports.closeQueues = closeQueues;
const bullmq_1 = require("bullmq");
Object.defineProperty(exports, "Worker", { enumerable: true, get: function () { return bullmq_1.Worker; } });
const redis_1 = require("./redis");
const connection = redis_1.redis;
exports.queues = {
    ticketProcessing: new bullmq_1.Queue('ticket-processing', { connection }),
    aiClassification: new bullmq_1.Queue('ai-classification', { connection }),
    slaMonitoring: new bullmq_1.Queue('sla-monitoring', { connection }),
    notifications: new bullmq_1.Queue('notifications', { connection }),
    fieldProofVerification: new bullmq_1.Queue('field-proof-verification', { connection }),
    repeatFailureDetection: new bullmq_1.Queue('repeat-failure-detection', { connection }),
    offlineSync: new bullmq_1.Queue('offline-sync', { connection }),
    mediaProcessing: new bullmq_1.Queue('media-processing', { connection }),
};
exports.queueEvents = {
    ticketProcessing: new bullmq_1.QueueEvents('ticket-processing', { connection }),
    aiClassification: new bullmq_1.QueueEvents('ai-classification', { connection }),
    slaMonitoring: new bullmq_1.QueueEvents('sla-monitoring', { connection }),
    notifications: new bullmq_1.QueueEvents('notifications', { connection }),
    fieldProofVerification: new bullmq_1.QueueEvents('field-proof-verification', { connection }),
    repeatFailureDetection: new bullmq_1.QueueEvents('repeat-failure-detection', { connection }),
    offlineSync: new bullmq_1.QueueEvents('offline-sync', { connection }),
    mediaProcessing: new bullmq_1.QueueEvents('media-processing', { connection }),
};
async function addJob(queueName, name, data, options) {
    const queue = exports.queues[queueName];
    return queue.add(name, data, {
        delay: options?.delay,
        priority: options?.priority,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 50,
    });
}
async function closeQueues() {
    await Promise.all(Object.values(exports.queues).map(q => q.close()));
    await Promise.all(Object.values(exports.queueEvents).map(qe => qe.close()));
}
//# sourceMappingURL=queues.js.map