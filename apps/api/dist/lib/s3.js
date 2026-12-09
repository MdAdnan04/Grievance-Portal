"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUCKETS = exports.s3Client = void 0;
exports.uploadToS3 = uploadToS3;
exports.getPresignedUploadUrl = getPresignedUploadUrl;
exports.getPresignedDownloadUrl = getPresignedDownloadUrl;
exports.deleteFromS3 = deleteFromS3;
exports.getObjectMetadata = getObjectMetadata;
exports.generateS3Key = generateS3Key;
const client_s3_1 = require("@aws-sdk/client-s3");
const s3_request_presigner_1 = require("@aws-sdk/s3-request-presigner");
const config_1 = require("../config");
const env = (0, config_1.getEnv)();
exports.s3Client = new client_s3_1.S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
    },
    forcePathStyle: true,
});
async function uploadToS3(bucket, key, body, contentType, metadata) {
    const command = new client_s3_1.PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        Metadata: metadata,
    });
    await exports.s3Client.send(command);
    return key;
}
async function getPresignedUploadUrl(bucket, key, contentType, expiresIn = 3600) {
    const command = new client_s3_1.PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
    });
    return (0, s3_request_presigner_1.getSignedUrl)(exports.s3Client, command, { expiresIn });
}
async function getPresignedDownloadUrl(bucket, key, expiresIn = 3600) {
    const command = new client_s3_1.GetObjectCommand({
        Bucket: bucket,
        Key: key,
    });
    return (0, s3_request_presigner_1.getSignedUrl)(exports.s3Client, command, { expiresIn });
}
async function deleteFromS3(bucket, key) {
    const command = new client_s3_1.DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
    });
    await exports.s3Client.send(command);
}
async function getObjectMetadata(bucket, key) {
    try {
        const command = new client_s3_1.HeadObjectCommand({
            Bucket: bucket,
            Key: key,
        });
        const response = await exports.s3Client.send(command);
        return {
            contentType: response.ContentType || 'application/octet-stream',
            contentLength: response.ContentLength || 0,
            metadata: response.Metadata || {},
        };
    }
    catch (error) {
        return null;
    }
}
function generateS3Key(prefix, userId, fileName) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    const ext = fileName.split('.').pop() || '';
    return `${prefix}/${userId}/${timestamp}-${random}.${ext}`;
}
exports.BUCKETS = {
    MEDIA: env.S3_BUCKET_MEDIA,
    THUMBNAILS: env.S3_BUCKET_THUMBNAILS,
};
//# sourceMappingURL=s3.js.map