import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { authenticate, AuthRequest } from '../middleware/auth';
import { orgOf } from '../services/tenant';
import { getTenantProviderConfig } from './integrations';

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

async function resolveS3ForOrg(orgId: string): Promise<{ client: S3Client; bucket: string; isPrivate: boolean; publicUrl?: string; endpoint?: string } | null> {
  const tenantCfg = await getTenantProviderConfig(orgId, 'storage').catch(() => null);
  if (tenantCfg?.bucket && tenantCfg?.accessKeyId && tenantCfg?.secretAccessKey) {
    return {
      client: new S3Client({
        region: tenantCfg.region || 'auto',
        endpoint: tenantCfg.endpoint || undefined,
        forcePathStyle: false,
        credentials: {
          accessKeyId: tenantCfg.accessKeyId,
          secretAccessKey: tenantCfg.secretAccessKey,
        },
      }),
      bucket: tenantCfg.bucket,
      isPrivate: true,
      endpoint: tenantCfg.endpoint,
    };
  }
  if (s3Client && process.env.S3_BUCKET) {
    return {
      client: s3Client,
      bucket: process.env.S3_BUCKET,
      isPrivate: isS3Private,
      publicUrl: process.env.S3_PUBLIC_URL,
      endpoint: process.env.S3_ENDPOINT,
    };
  }
  return null;
}

function getPublicBaseUrl(req: Request): string {
  const configured = (process.env.BACKEND_URL || '').trim().replace(/\/$/, '');
  if (configured) return configured;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || 'localhost:5000';
  return `${proto}://${host}`;
}

// POST /api/uploads
router.post('/', authenticate, upload.single('file'), async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, error: (req as any).blockedFileType ? 'This file type is not allowed.' : 'No file uploaded.' });
    return;
  }

  try {
    const orgId = orgOf(req);
    const resolved = await resolveS3ForOrg(orgId);
    const baseUrl = getPublicBaseUrl(req);

    if (resolved) {
      const ext = path.extname(req.file.originalname);
      const baseName = path.basename(req.file.originalname, ext).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
      const filenameOnly = `${baseName}_${uuidv4()}${ext}`;
      const key = `${orgId}/${filenameOnly}`;
      const bodyBuffer = req.file.buffer ?? fs.readFileSync(req.file.path);

      await resolved.client.send(
        new PutObjectCommand({
          Bucket: resolved.bucket,
          Key: key,
          Body: bodyBuffer,
          ContentType: req.file.mimetype,
        })
      );

      // Permanent short proxy URL that never expires (ideal for org logos & course thumbnails)
      const permanentUrl = `${baseUrl}/api/uploads/public/${encodeURIComponent(orgId)}/${encodeURIComponent(filenameOnly)}`;
      let fileUrl = permanentUrl;
      if (!resolved.isPrivate && resolved.publicUrl) {
        fileUrl = `${resolved.publicUrl.replace(/\/$/, '')}/${key}`;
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
          publicUrl: permanentUrl,
          storage: resolved.isPrivate ? 's3-private' : 's3',
        }
      });
      return;
    }

    const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
    res.json({
      success: true,
      data: {
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype,
        url: fileUrl,
        publicUrl: fileUrl,
        storage: 'local',
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Upload failed' });
  }
});

// GET /api/uploads/public/:orgId/:filename
// Permanent public streaming proxy for org logos & thumbnails stored in private B2/S3 (uses tenant BYOK or platform free tier)
router.get('/public/:orgId/:filename', async (req: Request, res: Response) => {
  try {
    const orgId = Array.isArray(req.params.orgId) ? req.params.orgId[0] : req.params.orgId;
    const filename = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
    if (!orgId || !filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      res.status(400).json({ success: false, error: 'Invalid file path' });
      return;
    }

    const resolved = await resolveS3ForOrg(orgId);
    if (resolved) {
      const key = `${orgId}/${filename}`;
      const obj = await resolved.client.send(new GetObjectCommand({ Bucket: resolved.bucket, Key: key }));
      if (obj.ContentType) res.setHeader('Content-Type', obj.ContentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const body: any = obj.Body;
      if (body && typeof body.pipe === 'function') {
        body.pipe(res);
      } else if (body && typeof body.transformToByteArray === 'function') {
        const bytes = await body.transformToByteArray();
        res.send(Buffer.from(bytes));
      } else {
        res.status(404).end();
      }
      return;
    }

    const localPath = path.join(UPLOADS_DIR, filename);
    if (fs.existsSync(localPath)) {
      res.sendFile(localPath);
      return;
    }
    res.status(404).json({ success: false, error: 'File not found' });
  } catch (err: any) {
    res.status(404).json({ success: false, error: 'File not found' });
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
