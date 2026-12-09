"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.processMediaUpload = processMediaUpload;
exports.getPresignedMediaUploadUrl = getPresignedMediaUploadUrl;
exports.getMediaDownloadUrl = getMediaDownloadUrl;
exports.getMediaThumbnailUrl = getMediaThumbnailUrl;
exports.getMediaType = getMediaType;
const sharp_1 = __importDefault(require("sharp"));
const exifr_1 = __importDefault(require("exifr"));
const uuid_1 = require("uuid");
const s3_1 = require("../lib/s3");
const prisma_1 = __importDefault(require("../lib/prisma"));
const client_1 = require("@prisma/client");
async function processMediaUpload(file, originalName, mimeType, userId, ticketId, isFieldProof = false, isLiveCapture = false) {
    const mediaId = (0, uuid_1.v4)();
    const type = getMediaType(mimeType);
    const s3Key = (0, s3_1.generateS3Key)(type === 'image' ? 'images' : type === 'video' ? 'videos' : 'audio', userId, originalName);
    await (0, s3_1.uploadToS3)(s3_1.BUCKETS.MEDIA, s3Key, file, mimeType);
    let width;
    let height;
    let durationSeconds;
    let thumbnailS3Key;
    let exifData;
    let gpsLatitude;
    let gpsLongitude;
    let gpsAccuracyMeters;
    let capturedAt;
    if (type === 'image') {
        const metadata = await (0, sharp_1.default)(file).metadata();
        width = metadata.width;
        height = metadata.height;
        const thumbnailBuffer = await (0, sharp_1.default)(file)
            .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();
        thumbnailS3Key = (0, s3_1.generateS3Key)('thumbnails', userId, `thumb-${originalName}`);
        await (0, s3_1.uploadToS3)(s3_1.BUCKETS.THUMBNAILS, thumbnailS3Key, thumbnailBuffer, 'image/jpeg');
        try {
            exifData = await exifr_1.default.parse(file, { gps: true, exif: true, iptc: false });
            if (exifData.GPSLatitude && exifData.GPSLongitude) {
                gpsLatitude = exifData.GPSLatitude;
                gpsLongitude = exifData.GPSLongitude;
                gpsAccuracyMeters = exifData.GPSAccuracy || exifData.GPSDOP ? Math.round(exifData.GPSDOP * 10) : undefined;
            }
            if (exifData.DateTimeOriginal) {
                capturedAt = new Date(exifData.DateTimeOriginal.replace(':', '-').replace(':', '-'));
            }
            else if (exifData.CreateDate) {
                capturedAt = new Date(exifData.CreateDate.replace(':', '-').replace(':', '-'));
            }
        }
        catch (e) {
            console.warn('EXIF parsing failed:', e);
        }
    }
    else if (type === 'video') {
        try {
            const metadata = await (0, sharp_1.default)(file).metadata();
            durationSeconds = metadata.duration ? Math.round(metadata.duration) : undefined;
        }
        catch (e) {
            console.warn('Video metadata extraction failed:', e);
        }
    }
    await prisma_1.default.media.create({
        data: {
            id: mediaId,
            ticketId,
            uploadedById: userId,
            type: type.toUpperCase(),
            mimeType,
            fileSize: BigInt(file.length),
            s3Key,
            s3Bucket: s3_1.BUCKETS.MEDIA,
            thumbnailS3Key,
            width,
            height,
            durationSeconds,
            exifData,
            gpsLatitude: gpsLatitude ? new client_1.Prisma.Decimal(gpsLatitude.toString()) : null,
            gpsLongitude: gpsLongitude ? new client_1.Prisma.Decimal(gpsLongitude.toString()) : null,
            gpsAccuracyMeters,
            capturedAt,
            isLiveCapture,
            isFieldProof,
        },
    });
    return {
        id: mediaId,
        s3Key,
        thumbnailS3Key,
        width,
        height,
        durationSeconds,
        exifData,
        gpsLatitude,
        gpsLongitude,
        gpsAccuracyMeters,
        capturedAt,
    };
}
async function getPresignedMediaUploadUrl(fileName, mimeType, userId, type = 'media') {
    const bucket = type === 'thumbnail' ? s3_1.BUCKETS.THUMBNAILS : s3_1.BUCKETS.MEDIA;
    const prefix = type === 'thumbnail' ? 'thumbnails' : getMediaType(mimeType) === 'image' ? 'images' : getMediaType(mimeType) === 'video' ? 'videos' : 'audio';
    const s3Key = (0, s3_1.generateS3Key)(prefix, userId, fileName);
    const uploadUrl = await (0, s3_1.getPresignedUploadUrl)(bucket, s3Key, mimeType);
    return { uploadUrl, s3Key, bucket };
}
async function getMediaDownloadUrl(mediaId) {
    const media = await prisma_1.default.media.findUnique({ where: { id: mediaId } });
    if (!media)
        return null;
    return (0, s3_1.getPresignedDownloadUrl)(media.s3Bucket, media.s3Key);
}
async function getMediaThumbnailUrl(mediaId) {
    const media = await prisma_1.default.media.findUnique({ where: { id: mediaId } });
    if (!media || !media.thumbnailS3Key)
        return null;
    return (0, s3_1.getPresignedDownloadUrl)(s3_1.BUCKETS.THUMBNAILS, media.thumbnailS3Key);
}
function getMediaType(mimeType) {
    if (mimeType.startsWith('image/'))
        return 'image';
    if (mimeType.startsWith('video/'))
        return 'video';
    return 'audio';
}
//# sourceMappingURL=media.js.map