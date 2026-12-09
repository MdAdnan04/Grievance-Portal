import { S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'stream';
export declare const s3Client: S3Client;
export declare function uploadToS3(bucket: string, key: string, body: Buffer | Readable | Blob, contentType: string, metadata?: Record<string, string>): Promise<string>;
export declare function getPresignedUploadUrl(bucket: string, key: string, contentType: string, expiresIn?: number): Promise<string>;
export declare function getPresignedDownloadUrl(bucket: string, key: string, expiresIn?: number): Promise<string>;
export declare function deleteFromS3(bucket: string, key: string): Promise<void>;
export declare function getObjectMetadata(bucket: string, key: string): Promise<{
    contentType: string;
    contentLength: number;
    metadata: Record<string, string>;
} | null>;
export declare function generateS3Key(prefix: string, userId: string, fileName: string): string;
export declare const BUCKETS: {
    readonly MEDIA: string;
    readonly THUMBNAILS: string;
};
//# sourceMappingURL=s3.d.ts.map