import sharp from 'sharp';
import exifr from 'exifr';
import { v4 as uuidv4 } from 'uuid';
import { uploadToS3, getPresignedUploadUrl, generateS3Key, BUCKETS, getPresignedDownloadUrl } from '../lib/s3';
import prisma from '../lib/prisma';
import { MediaType } from '@prisma/client';
import { Prisma } from '@prisma/client';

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

export async function processMediaUpload(
  file: Buffer,
  originalName: string,
  mimeType: string,
  userId: string,
  ticketId: string,
  isFieldProof: boolean = false,
  isLiveCapture: boolean = false
): Promise<ProcessedMedia> {
  const mediaId = uuidv4();
  const type = getMediaType(mimeType);
  const s3Key = generateS3Key(type === 'image' ? 'images' : type === 'video' ? 'videos' : 'audio', userId, originalName);
  
  await uploadToS3(BUCKETS.MEDIA, s3Key, file, mimeType);
  
  let width: number | undefined;
  let height: number | undefined;
  let durationSeconds: number | undefined;
  let thumbnailS3Key: string | undefined;
  let exifData: any;
  let gpsLatitude: number | undefined;
  let gpsLongitude: number | undefined;
  let gpsAccuracyMeters: number | undefined;
  let capturedAt: Date | undefined;
  
  if (type === 'image') {
    const metadata = await sharp(file).metadata();
    width = metadata.width;
    height = metadata.height;
    
    const thumbnailBuffer = await sharp(file)
      .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    
    thumbnailS3Key = generateS3Key('thumbnails', userId, `thumb-${originalName}`);
    await uploadToS3(BUCKETS.THUMBNAILS, thumbnailS3Key, thumbnailBuffer, 'image/jpeg');
    
    try {
      exifData = await exifr.parse(file, { gps: true, exif: true, iptc: false });
      
      if (exifData.GPSLatitude && exifData.GPSLongitude) {
        gpsLatitude = exifData.GPSLatitude;
        gpsLongitude = exifData.GPSLongitude;
        gpsAccuracyMeters = exifData.GPSAccuracy || exifData.GPSDOP ? Math.round(exifData.GPSDOP * 10) : undefined;
      }
      
      if (exifData.DateTimeOriginal) {
        capturedAt = new Date(exifData.DateTimeOriginal.replace(':', '-').replace(':', '-'));
      } else if (exifData.CreateDate) {
        capturedAt = new Date(exifData.CreateDate.replace(':', '-').replace(':', '-'));
      }
    } catch (e) {
      console.warn('EXIF parsing failed:', e);
    }
  } else if (type === 'video') {
    try {
      const metadata = await sharp(file).metadata();
      durationSeconds = (metadata as any).duration ? Math.round((metadata as any).duration) : undefined;
    } catch (e) {
      console.warn('Video metadata extraction failed:', e);
    }
  }
  
  await prisma.media.create({
    data: {
      id: mediaId,
      ticketId,
      uploadedById: userId,
      type: type.toUpperCase() as MediaType,
      mimeType,
      fileSize: BigInt(file.length),
      s3Key,
      s3Bucket: BUCKETS.MEDIA,
      thumbnailS3Key,
      width,
      height,
      durationSeconds,
      exifData,
      gpsLatitude: gpsLatitude ? new Prisma.Decimal(gpsLatitude.toString()) : null,
      gpsLongitude: gpsLongitude ? new Prisma.Decimal(gpsLongitude.toString()) : null,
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

export async function getPresignedMediaUploadUrl(
  fileName: string,
  mimeType: string,
  userId: string,
  type: 'media' | 'thumbnail' = 'media'
): Promise<{ uploadUrl: string; s3Key: string; bucket: string }> {
  const bucket = type === 'thumbnail' ? BUCKETS.THUMBNAILS : BUCKETS.MEDIA;
  const prefix = type === 'thumbnail' ? 'thumbnails' : getMediaType(mimeType) === 'image' ? 'images' : getMediaType(mimeType) === 'video' ? 'videos' : 'audio';
  const s3Key = generateS3Key(prefix, userId, fileName);
  
  const uploadUrl = await getPresignedUploadUrl(bucket, s3Key, mimeType);
  
  return { uploadUrl, s3Key, bucket };
}

export async function getMediaDownloadUrl(mediaId: string): Promise<string | null> {
  const media = await prisma.media.findUnique({ where: { id: mediaId } });
  if (!media) return null;
  
  return getPresignedDownloadUrl(media.s3Bucket, media.s3Key);
}

export async function getMediaThumbnailUrl(mediaId: string): Promise<string | null> {
  const media = await prisma.media.findUnique({ where: { id: mediaId } });
  if (!media || !media.thumbnailS3Key) return null;
  
  return getPresignedDownloadUrl(BUCKETS.THUMBNAILS, media.thumbnailS3Key);
}

export function getMediaType(mimeType: string): 'image' | 'video' | 'audio' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'audio';
}

