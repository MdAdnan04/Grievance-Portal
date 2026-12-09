export interface ProcessedMedia {
    id: string;
    s3Key: string;
    thumbnailS3Key?: string;
    width?: number;
    height?: number;
    durationSeconds?: number;
    exifData?: any;
    gpsLatitude?: number;
    gpsLongitude?: number;
    gpsAccuracyMeters?: number;
    capturedAt?: Date;
}
export declare function processMediaUpload(file: Buffer, originalName: string, mimeType: string, userId: string, ticketId: string, isFieldProof?: boolean, isLiveCapture?: boolean): Promise<ProcessedMedia>;
export declare function getPresignedMediaUploadUrl(fileName: string, mimeType: string, userId: string, type?: 'media' | 'thumbnail'): Promise<{
    uploadUrl: string;
    s3Key: string;
    bucket: string;
}>;
export declare function getMediaDownloadUrl(mediaId: string): Promise<string | null>;
export declare function getMediaThumbnailUrl(mediaId: string): Promise<string | null>;
export declare function getMediaType(mimeType: string): 'image' | 'video' | 'audio';
//# sourceMappingURL=media.d.ts.map