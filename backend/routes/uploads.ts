import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { authenticate, AuthRequest } from '../middleware/auth';
import { orgOf } from '../services/tenant';

const router = Router();

const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
const isS3Configured = Boolean(
  process.env.S3_BUCKET &&
  process.env.S3_ACCESS_KEY_ID &&
  process.env.S3_SECRET_ACCESS_KEY
);
const isS3Private = process.env.S3_PRIVATE === 'true' || !process.env.S3_PUBLIC_URL;

const s3Client = isS3Configured
  ? new S3Client({
      region: process.env.S3_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
      },
    })
  : null;

async function createPresignedReadUrl(key: string, expiresInSeconds = 3600): Promise<string> {
  if (!s3Client || !process.env.S3_BUCKET) {
    throw new Error('S3 storage is not configured');
  }
  const command = new GetObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
  });
  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}

if (!isS3Configured && !fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
    // Uploads are served without a login, so the name must not be guessable.
    cb(null, `${baseName}_${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage: isS3Configured ? multer.memoryStorage() : diskStorage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    // These would run as a web page on the API's own origin.
    const blocked = ['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs'].includes(path.extname(file.originalname).toLowerCase());
    if (blocked) (req as any).blockedFileType = true;
    cb(null, !blocked);
  }
});

// POST /api/uploads
router.post('/', authenticate, upload.single('file'), async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, error: (req as any).blockedFileType ? 'This file type is not allowed.' : 'No file uploaded.' });
    return;
  }

  try {
    if (s3Client && process.env.S3_BUCKET) {
      const ext = path.extname(req.file.originalname);
      const baseName = path.basename(req.file.originalname, ext).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
      const orgId = orgOf(req);
      const key = `${orgId}/${baseName}_${uuidv4()}${ext}`;

      await s3Client.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: key,
          Body: req.file.buffer,
          ContentType: req.file.mimetype,
        })
      );

      let fileUrl: string;
      if (isS3Private) {
        fileUrl = await createPresignedReadUrl(key, 3600);
      } else {
        const publicBase = (process.env.S3_PUBLIC_URL || `${process.env.S3_ENDPOINT || ''}/${process.env.S3_BUCKET}`).replace(/\/$/, '');
        fileUrl = `${publicBase}/${key}`;
      }

      res.json({
        success: true,
        data: {
          filename: key,
          key,
          originalName: req.file.originalname,
          size: req.file.size,
          mimetype: req.file.mimetype,
          url: fileUrl,
          storage: isS3Private ? 's3-private' : 's3',
        }
      });
      return;
    }

    const backendUrl = (process.env.BACKEND_URL || '').replace(/\/$/, '');
    const fileUrl = `${backendUrl}/uploads/${req.file.filename}`;

    res.json({
      success: true,
      data: {
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: fileUrl,
        storage: 'local',
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Upload failed' });
  }
});

// GET /api/uploads/signed-url?key=<orgId>/<filename>
// Tenant-scoped presigned URL generator for private S3/Backblaze B2 buckets
router.get('/signed-url', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rawKey = req.query.key;
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
      res.status(400).json({ success: false, error: 'Missing file key' });
      return;
    }
    const key = rawKey.trim();
    const orgId = orgOf(req);
    if (!key.startsWith(`${orgId}/`)) {
      res.status(403).json({ success: false, error: 'Forbidden: cross-organization file access denied' });
      return;
    }
    if (!isS3Configured) {
      res.status(503).json({ success: false, error: 'Cloud storage is not configured' });
      return;
    }

    const url = await createPresignedReadUrl(key, 3600);
    res.json({ success: true, data: { key, url, expiresIn: 3600 } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to sign URL' });
  }
});

export default router;
