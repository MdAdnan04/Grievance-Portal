"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const errorHandler_1 = require("../middleware/errorHandler");
const auth_1 = require("../middleware/auth");
const prisma_1 = __importDefault(require("../lib/prisma"));
const media_1 = require("../services/media");
const router = (0, express_1.Router)();
router.get('/:id/download', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const media = await prisma_1.default.media.findUnique({ where: { id } });
    if (!media)
        throw new errorHandler_1.AppError(404, 'Media not found');
    const url = await (0, media_1.getMediaDownloadUrl)(id);
    if (!url)
        throw new errorHandler_1.AppError(404, 'Media file not found');
    res.redirect(url);
}));
router.get('/:id/thumbnail', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { id } = zod_1.z.object({ id: zod_1.z.string().uuid() }).parse(req.params);
    const media = await prisma_1.default.media.findUnique({ where: { id } });
    if (!media)
        throw new errorHandler_1.AppError(404, 'Media not found');
    const url = await (0, media_1.getMediaThumbnailUrl)(id);
    if (!url)
        throw new errorHandler_1.AppError(404, 'Thumbnail not found');
    res.redirect(url);
}));
router.post('/presigned-url', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { fileName, mimeType, type } = zod_1.z.object({
        fileName: zod_1.z.string(),
        mimeType: zod_1.z.string(),
        type: zod_1.z.enum(['media', 'thumbnail']).default('media'),
    }).parse(req.body);
    const result = await (0, media_1.getPresignedMediaUploadUrl)(fileName, mimeType, req.user.userId, type);
    res.json(result);
}));
router.post('/confirm-upload', auth_1.authenticate, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { s3Key, bucket, fileName, mimeType, fileSize, ticketId, isFieldProof, isLiveCapture } = zod_1.z.object({
        s3Key: zod_1.z.string(),
        bucket: zod_1.z.string(),
        fileName: zod_1.z.string(),
        mimeType: zod_1.z.string(),
        fileSize: zod_1.z.number().positive(),
        ticketId: zod_1.z.string().uuid().optional(),
        isFieldProof: zod_1.z.boolean().default(false),
        isLiveCapture: zod_1.z.boolean().default(false),
    }).parse(req.body);
    const ticket = ticketId ? await prisma_1.default.ticket.findUnique({ where: { id: ticketId } }) : null;
    if (ticketId && !ticket)
        throw new errorHandler_1.AppError(404, 'Ticket not found');
    const { v4: uuidv4 } = await import('uuid');
    const mediaId = uuidv4();
    const type = getMediaType(mimeType);
    await prisma_1.default.media.create({
        data: {
            id: mediaId,
            ticketId: (ticket?.id ?? undefined),
            uploadedById: req.user.userId,
            type: type.toUpperCase(),
            mimeType,
            fileSize: BigInt(fileSize),
            s3Key,
            s3Bucket: bucket,
            isLiveCapture,
            isFieldProof,
        },
    });
    res.json({ mediaId });
}));
function getMediaType(mimeType) {
    if (mimeType.startsWith('image/'))
        return 'image';
    if (mimeType.startsWith('video/'))
        return 'video';
    return 'audio';
}
exports.default = router;
//# sourceMappingURL=media.js.map