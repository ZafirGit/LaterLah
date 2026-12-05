import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import {
  askGuardian,
  extractFromImage,
  GeminiConfigError,
  GeminiExtractionError,
  mintLiveToken,
  RateLimitError,
} from './gemini.js';
import {
  createBill,
  createPlan,
  deleteAllUserData,
  deleteBill,
  deletePlan,
  getProfile,
  getSnapshot,
  listBills,
  listPlans,
  markPlanPaid,
  NotFoundError,
  recordBillPayment,
  replaceWithDemoData,
  updateBill,
  updatePlan,
  updateProfile,
  UUID_REGEX,
  ValidationError,
} from './firestore.js';

const app = express();
const PORT = Number(process.env.PORT || 8080);

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new ValidationError('Only PNG, JPEG, or WebP screenshots are supported.'));
    }
  },
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

interface AuthedRequest extends Request {
  userId?: string;
}

function requireUserId(req: AuthedRequest, res: Response, next: NextFunction) {
  const userId = req.header('X-LaterLah-User');
  if (!userId || !UUID_REGEX.test(userId)) {
    res.status(400).json({
      error: 'Missing or invalid X-LaterLah-User header (must be a valid UUID).',
    });
    return;
  }
  req.userId = userId;
  next();
}

function asyncHandler(
  fn: (req: AuthedRequest, res: Response) => Promise<void>
): (req: AuthedRequest, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    fn(req, res).catch(next);
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'laterlah',
    time: new Date().toISOString(),
    modelsConfigured: {
      extract: Boolean(process.env.GEMINI_EXTRACT_MODEL),
      live: Boolean(process.env.GEMINI_LIVE_MODEL),
    },
  });
});

// --- Profile ---
app.get(
  '/api/profile',
  requireUserId,
  asyncHandler(async (req, res) => {
    const profile = await getProfile(req.userId!);
    res.json(profile);
  })
);

app.put(
  '/api/profile',
  requireUserId,
  asyncHandler(async (req, res) => {
    const profile = await updateProfile(req.userId!, req.body ?? {});
    res.json(profile);
  })
);

// --- BNPL Plans ---
app.get(
  '/api/plans',
  requireUserId,
  asyncHandler(async (req, res) => {
    const plans = await listPlans(req.userId!);
    res.json({ plans });
  })
);

app.post(
  '/api/plans',
  requireUserId,
  asyncHandler(async (req, res) => {
    const plan = await createPlan(req.userId!, req.body ?? {});
    res.status(201).json(plan);
  })
);

app.patch(
  '/api/plans/:id',
  requireUserId,
  asyncHandler(async (req, res) => {
    const plan = await updatePlan(req.userId!, String(req.params.id), req.body ?? {});
    res.json(plan);
  })
);

app.delete(
  '/api/plans/:id',
  requireUserId,
  asyncHandler(async (req, res) => {
    await deletePlan(req.userId!, String(req.params.id));
    res.status(204).end();
  })
);

app.post(
  '/api/plans/:id/mark-paid',
  requireUserId,
  asyncHandler(async (req, res) => {
    const plan = await markPlanPaid(req.userId!, String(req.params.id));
    res.json(plan);
  })
);

// --- Credit Card Bills ---
app.get(
  '/api/bills',
  requireUserId,
  asyncHandler(async (req, res) => {
    const bills = await listBills(req.userId!);
    res.json({ bills });
  })
);

app.post(
  '/api/bills',
  requireUserId,
  asyncHandler(async (req, res) => {
    const bill = await createBill(req.userId!, req.body ?? {});
    res.status(201).json(bill);
  })
);

app.patch(
  '/api/bills/:id',
  requireUserId,
  asyncHandler(async (req, res) => {
    const bill = await updateBill(req.userId!, String(req.params.id), req.body ?? {});
    res.json(bill);
  })
);

app.delete(
  '/api/bills/:id',
  requireUserId,
  asyncHandler(async (req, res) => {
    await deleteBill(req.userId!, String(req.params.id));
    res.status(204).end();
  })
);

app.post(
  '/api/bills/:id/payment',
  requireUserId,
  asyncHandler(async (req, res) => {
    const bill = await recordBillPayment(req.userId!, String(req.params.id), req.body ?? {});
    res.json(bill);
  })
);

// --- Snapshot / Demo Data / Delete Me ---
app.get(
  '/api/snapshot',
  requireUserId,
  asyncHandler(async (req, res) => {
    const snapshot = await getSnapshot(req.userId!);
    res.json(snapshot);
  })
);

app.post(
  '/api/demo-data',
  requireUserId,
  asyncHandler(async (req, res) => {
    const snapshot = await replaceWithDemoData(req.userId!);
    res.json(snapshot);
  })
);

app.delete(
  '/api/me',
  requireUserId,
  asyncHandler(async (req, res) => {
    await deleteAllUserData(req.userId!);
    res.json({ ok: true });
  })
);

// --- Gemini Screenshot Extraction ---
app.post(
  '/api/extract',
  requireUserId,
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new ValidationError('Please attach a PNG, JPEG, or WebP screenshot (max 8 MB).');
    }
    const result = await extractFromImage(req.file.buffer, req.file.mimetype);
    res.json(result);
  })
);

// --- Checkout Guardian Text Mode (Function Calling) ---
app.post(
  '/api/ask',
  requireUserId,
  (req, res, next) => {
    if (req.is('multipart/form-data')) {
      upload.single('image')(req, res, next);
      return;
    }
    next();
  },
  asyncHandler(async (req, res) => {
    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!rawQuestion) {
      throw new ValidationError('Please enter a question for Checkout Guardian.');
    }
    const snapshot = await getSnapshot(req.userId!);
    const response = await askGuardian({
      question: rawQuestion,
      snapshot,
      imageBuffer: req.file?.buffer,
      mimeType: req.file?.mimetype,
    });
    res.json(response);
  })
);

// --- Checkout Guardian Live Mode Ephemeral Token ---
app.post(
  '/api/live-token',
  requireUserId,
  asyncHandler(async (req, res) => {
    const proactive = Boolean(req.body?.proactive);
    const tokenInfo = await mintLiveToken(req.userId!, { proactive });
    res.json(tokenInfo);
  })
);

// Serve static frontend build in production
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ValidationError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (
    err instanceof GeminiConfigError ||
    err instanceof GeminiExtractionError ||
    err instanceof RateLimitError
  ) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Screenshot is too large (max 8 MB).' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('Server error:', err);
  if (
    message.includes('PERMISSION_DENIED') ||
    message.includes('UNAUTHENTICATED') ||
    message.includes('Could not load the default credentials')
  ) {
    res.status(503).json({
      error:
        'Firestore credentials or permissions error. Locally, run `gcloud auth application-default login`. On Cloud Run, ensure the service account has the Cloud Datastore User role.',
    });
    return;
  }
  res.status(500).json({ error: message });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`LaterLah server listening on http://0.0.0.0:${PORT}`);
});
