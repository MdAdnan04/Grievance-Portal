import { Queue, QueueEvents, Worker } from 'bullmq';
import { redis } from './redis';
import { getEnv } from '../config';

const connection = redis;

export const queues = {
  ticketProcessing: new Queue('ticket-processing', { connection }),
  aiClassification: new Queue('ai-classification', { connection }),
  slaMonitoring: new Queue('sla-monitoring', { connection }),
  notifications: new Queue('notifications', { connection }),
  fieldProofVerification: new Queue('field-proof-verification', { connection }),
  repeatFailureDetection: new Queue('repeat-failure-detection', { connection }),
  offlineSync: new Queue('offline-sync', { connection }),
  mediaProcessing: new Queue('media-processing', { connection }),
};

export const queueEvents = {
  ticketProcessing: new QueueEvents('ticket-processing', { connection }),
  aiClassification: new QueueEvents('ai-classification', { connection }),
  slaMonitoring: new QueueEvents('sla-monitoring', { connection }),
  notifications: new QueueEvents('notifications', { connection }),
  fieldProofVerification: new QueueEvents('field-proof-verification', { connection }),
  repeatFailureDetection: new QueueEvents('repeat-failure-detection', { connection }),
  offlineSync: new QueueEvents('offline-sync', { connection }),
  mediaProcessing: new QueueEvents('media-processing', { connection }),
};

export async function addJob<T>(queueName: keyof typeof queues, name: string, data: T, options?: { delay?: number; priority?: number }) {
  const queue = queues[queueName];
  return queue.add(name, data, {
    delay: options?.delay,
    priority: options?.priority,
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 50,
  });
}

export async function closeQueues() {
  await Promise.all(Object.values(queues).map(q => q.close()));
  await Promise.all(Object.values(queueEvents).map(qe => qe.close()));
}

export { Worker };

