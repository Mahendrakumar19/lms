import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();

const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
    // Uploads are served without a login, so the name must not be guessable.
    cb(null, `${baseName}_${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    // These would run as a web page on the API's own origin.
    const blocked = ['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs'].includes(path.extname(file.originalname).toLowerCase());
    if (blocked) (req as any).blockedFileType = true;
    cb(null, !blocked);
  }
});

// POST /api/uploads
router.post('/', authenticate, upload.single('file'), (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, error: (req as any).blockedFileType ? 'This file type is not allowed.' : 'No file uploaded.' });
    return;
  }

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:5000';
  const fileUrl = `${backendUrl}/uploads/${req.file.filename}`;

  res.json({
    success: true,
    data: {
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype,
      url: fileUrl
    }
  });
});

export default router;
