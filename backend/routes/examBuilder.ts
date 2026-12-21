import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { execute, query, queryOne } from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { inOrg, orgOf } from '../services/tenant';

const router = Router();

let schemaReady = false;
async function ensureBuilderSchema(): Promise<void> {
  if (schemaReady) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS question_bank (
      id VARCHAR(64) PRIMARY KEY,
      organization_id VARCHAR(64) NOT NULL DEFAULT 'default-org',
      topic VARCHAR(120) DEFAULT 'General',
      difficulty VARCHAR(20) NOT NULL DEFAULT 'medium',
      question_text TEXT NOT NULL,
      options JSONB NOT NULL,
      correct_answer TEXT NOT NULL,
      marks NUMERIC(6,2) NOT NULL DEFAULT 1,
      negative_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
      explanation TEXT DEFAULT '',
      image_url TEXT,
      created_by VARCHAR(64),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_qbank_org_topic_diff ON question_bank (organization_id, topic, difficulty)`);

  await execute(`ALTER TABLE question_bank ADD COLUMN IF NOT EXISTS image_url TEXT`);
  await execute(`ALTER TABLE questions ADD COLUMN IF NOT EXISTS image_url TEXT`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS time_limit_minutes INT DEFAULT 60`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS passing_score NUMERIC(5,2) DEFAULT 40`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS max_attempts INT DEFAULT 1`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS negative_marking NUMERIC(5,2) DEFAULT 0`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN DEFAULT false`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS shuffle_options BOOLEAN DEFAULT false`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS show_result_immediately BOOLEAN DEFAULT true`);
  await execute(`ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS proctoring_enabled BOOLEAN DEFAULT false`);

  schemaReady = true;
}

// Public template download (no sensitive data)
router.get('/template/csv', (_req, res: Response) => {
  const csv = [
    'question,optionA,optionB,optionC,optionD,correctAnswer,marks,explanation',
    '"What is the time complexity of binary search?","O(n)","O(log n)","O(n log n)","O(1)","B","1","Binary search halves the search space each step."',
    '"Which HTTP status code means Unauthorized?","200","401","403","404","B","1","401 indicates missing or invalid authentication."',
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="question-import-template.csv"');
  res.send(csv);
});

// All routes below require authenticated admin
router.use(authenticate, requireAdmin);

// GET /api/exams/builder/quizzes/:quizId/blueprint
router.get('/quizzes/:quizId/blueprint', inOrg('quiz', 'params.quizId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const row = await queryOne(
      `SELECT id, title,
              COALESCE(time_limit_minutes, 60) AS "timeLimitMinutes",
              COALESCE(passing_score, 40) AS "passingScore",
              COALESCE(max_attempts, 1) AS "maxAttempts",
              COALESCE(negative_marking, 0) AS "negativeMarking",
              COALESCE(shuffle_questions, false) AS "shuffleQuestions",
              COALESCE(shuffle_options, false) AS "shuffleOptions",
              COALESCE(show_result_immediately, true) AS "showResultImmediately",
              COALESCE(proctoring_enabled, false) AS "proctoringEnabled"
       FROM quizzes WHERE id = $1`,
      [quizId]
    );
    if (!row) {
      res.status(404).json({ success: false, error: 'Quiz not found' });
      return;
    }
    res.json({ success: true, data: row });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const BlueprintSchema = z.object({
  timeLimitMinutes: z.number().int().min(1).max(600),
  passingScore: z.number().min(0).max(100),
  maxAttempts: z.number().int().min(1).max(50),
  negativeMarking: z.number().min(0).max(10),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  showResultImmediately: z.boolean(),
  proctoringEnabled: z.boolean(),
});

// PUT /api/exams/builder/quizzes/:quizId/blueprint
router.put('/quizzes/:quizId/blueprint', inOrg('quiz', 'params.quizId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const parsed = BlueprintSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    const d = parsed.data;
    await execute(
      `UPDATE quizzes
       SET time_limit_minutes = $1, passing_score = $2, max_attempts = $3,
           negative_marking = $4, shuffle_questions = $5, shuffle_options = $6,
           show_result_immediately = $7, proctoring_enabled = $8, updated_at = NOW()
       WHERE id = $9`,
      [d.timeLimitMinutes, d.passingScore, d.maxAttempts, d.negativeMarking, d.shuffleQuestions, d.shuffleOptions, d.showResultImmediately, d.proctoringEnabled, quizId]
    );
    res.json({ success: true, data: { id: quizId, ...d } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exams/builder/question-bank
router.get('/question-bank', async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const orgId = orgOf(req);
    const topic = typeof req.query.topic === 'string' ? req.query.topic.trim() : '';
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const clauses = ['organization_id = $1'];
    const params: any[] = [orgId];
    if (topic) {
      params.push(topic);
      clauses.push(`LOWER(topic) = LOWER($${params.length})`);
    }
    if (difficulty) {
      params.push(difficulty);
      clauses.push(`LOWER(difficulty) = LOWER($${params.length})`);
    }
    if (search) {
      params.push(`%${search}%`);
      clauses.push(`question_text ILIKE $${params.length}`);
    }

    const rows = await query(
      `SELECT id, topic, difficulty, question_text AS "questionText", options,
              correct_answer AS "correctAnswer", marks, negative_marks AS "negativeMarks",
              explanation, image_url AS "imageUrl", created_at AS "createdAt"
       FROM question_bank
       WHERE ${clauses.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const BankQuestionSchema = z.object({
  topic: z.string().trim().min(1).max(120).default('General'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  questionText: z.string().trim().min(3).max(4000),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correctAnswerIndex: z.number().int().min(0).max(5),
  marks: z.number().min(0.25).max(100).default(1),
  negativeMarks: z.number().min(0).max(50).default(0),
  explanation: z.string().max(2000).optional().default(''),
  imageUrl: z.string().url().max(1000).optional().nullable(),
});

// POST /api/exams/builder/question-bank
router.post('/question-bank', async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const parsed = BankQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const d = parsed.data;
    if (d.correctAnswerIndex >= d.options.length) {
      res.status(400).json({ success: false, error: 'Correct answer index out of range' });
      return;
    }
    const id = uuidv4();
    const orgId = orgOf(req);
    const correctAnswer = d.options[d.correctAnswerIndex];
    await execute(
      `INSERT INTO question_bank (id, organization_id, topic, difficulty, question_text, options, correct_answer, marks, negative_marks, explanation, image_url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12)`,
      [id, orgId, d.topic, d.difficulty, d.questionText, JSON.stringify(d.options), correctAnswer, d.marks, d.negativeMarks, d.explanation || '', d.imageUrl || null, req.user!.userId]
    );
    res.status(201).json({
      success: true,
      data: { id, topic: d.topic, difficulty: d.difficulty, questionText: d.questionText, options: d.options, correctAnswer, marks: d.marks, negativeMarks: d.negativeMarks, explanation: d.explanation || '', imageUrl: d.imageUrl || null },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/exams/builder/question-bank/:id
router.delete('/question-bank/:id', async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const orgId = orgOf(req);
    const result = await execute('DELETE FROM question_bank WHERE id = $1 AND organization_id = $2', [id, orgId]);
    if (!result.rowCount) {
      res.status(404).json({ success: false, error: 'Question not found' });
      return;
    }
    res.json({ success: true, message: 'Question deleted' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/builder/question-bank/populate-quiz
router.post('/question-bank/populate-quiz', inOrg('quiz', 'body.quizId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const orgId = orgOf(req);
    const schema = z.object({
      quizId: z.string().min(1),
      count: z.number().int().min(1).max(200),
      topic: z.string().trim().optional(),
      difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const { quizId, count, topic, difficulty } = parsed.data;
    const clauses = ['organization_id = $1'];
    const params: any[] = [orgId];
    if (topic) {
      params.push(topic);
      clauses.push(`LOWER(topic) = LOWER($${params.length})`);
    }
    if (difficulty) {
      params.push(difficulty);
      clauses.push(`LOWER(difficulty) = LOWER($${params.length})`);
    }
    params.push(count);
    const picked = await query(
      `SELECT question_text, options, correct_answer, marks, negative_marks, explanation, image_url
       FROM question_bank
       WHERE ${clauses.join(' AND ')}
       ORDER BY RANDOM()
       LIMIT $${params.length}`,
      params
    );
    if (!picked.length) {
      res.status(404).json({ success: false, error: 'No matching questions found in question bank' });
      return;
    }

    const orderRow = await queryOne<{ max_order: string }>('SELECT COALESCE(MAX(order_index), 0)::text AS max_order FROM questions WHERE quiz_id = $1', [quizId]);
    let orderIdx = Number(orderRow?.max_order || 0);

    for (const q of picked as any[]) {
      orderIdx += 1;
      await execute(
        `INSERT INTO questions (id, quiz_id, question_text, options, correct_answer, marks, negative_marks, explanation, image_url, order_index, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())`,
        [uuidv4(), quizId, q.question_text, JSON.stringify(q.options), q.correct_answer, q.marks || 1, q.negative_marks || 0, q.explanation || '', q.image_url || null, orderIdx]
      );
    }

    res.json({ success: true, data: { inserted: picked.length, quizId } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/builder/modules/:courseId/clone
router.post('/modules/:courseId/clone', inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const sourceId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const orgId = orgOf(req);
    const source = await queryOne<any>('SELECT * FROM courses WHERE id = $1 AND organization_id = $2', [sourceId, orgId]);
    if (!source) {
      res.status(404).json({ success: false, error: 'Exam not found' });
      return;
    }

    const newTitle = typeof req.body?.newTitle === 'string' && req.body.newTitle.trim()
      ? req.body.newTitle.trim()
      : `${source.title} (Copy)`;
    const newId = uuidv4();
    const newSlug = `${newTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'exam'}-${Date.now().toString(36)}`;

    await execute(
      `INSERT INTO courses (id, title, slug, description, instructor_id, organization_id, type, duration, price, is_published, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false, NOW(), NOW())`,
      [newId, newTitle, newSlug, source.description || '', req.user!.userId, orgId, source.type || 'exam', source.duration || '180 mins', source.price || 0]
    );

    const sourceQuizzes = await query<any>('SELECT * FROM quizzes WHERE course_id = $1', [sourceId]);
    let clonedQuizzes = 0;
    let clonedQuestions = 0;

    for (const qz of sourceQuizzes) {
      const newQuizId = uuidv4();
      await execute(
        `INSERT INTO quizzes (id, course_id, title, is_published, time_limit_minutes, passing_score, max_attempts, negative_marking, shuffle_questions, shuffle_options, show_result_immediately, proctoring_enabled, created_at, updated_at)
         VALUES ($1, $2, $3, false, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())`,
        [
          newQuizId, newId, qz.title,
          qz.time_limit_minutes ?? 60, qz.passing_score ?? 40, qz.max_attempts ?? 1,
          qz.negative_marking ?? 0, Boolean(qz.shuffle_questions), Boolean(qz.shuffle_options),
          qz.show_result_immediately !== false, Boolean(qz.proctoring_enabled),
        ]
      );
      clonedQuizzes += 1;

      const qs = await query<any>('SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index ASC', [qz.id]);
      for (const q of qs) {
        await execute(
          `INSERT INTO questions (id, quiz_id, question_text, options, correct_answer, marks, negative_marks, explanation, order_index, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
          [uuidv4(), newQuizId, q.question_text, JSON.stringify(q.options), q.correct_answer, q.marks || 1, q.negative_marks || 0, q.explanation || '', q.order_index || 1]
        );
        clonedQuestions += 1;
      }
    }

    res.status(201).json({
      success: true,
      data: { id: newId, title: newTitle, slug: newSlug, clonedQuizzes, clonedQuestions },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exams/builder/generate-from-text
// Smart Auto-Quiz Generator: uses Gemini API if GEMINI_API_KEY is set, otherwise extracts structured MCQs from text
router.post('/generate-from-text', async (req: AuthRequest, res: Response) => {
  try {
    await ensureBuilderSchema();
    const schema = z.object({
      text: z.string().trim().min(20).max(20000),
      topic: z.string().trim().min(1).max(120).default('General'),
      difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
      count: z.number().int().min(1).max(25).default(5),
      saveToBank: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }

    const { text, topic, difficulty, count, saveToBank } = parsed.data;
    const orgId = orgOf(req);
    let generated: { questionText: string; options: string[]; correctAnswerIndex: number; explanation: string }[] = [];
    let provider = 'gemini';

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      const prompt = `Generate exactly ${count} ${difficulty} multiple-choice questions on topic "${topic}" from the following study material. Return ONLY a valid JSON array where each element has: {"questionText":"...","options":["...","...","...","..."],"correctAnswerIndex":0,"explanation":"..."}.\n\nMaterial:\n${text}`;
      const apiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      if (apiRes.ok) {
        const json: any = await apiRes.json();
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = raw.replace(/```json|```/g, '').trim();
        const arr = JSON.parse(cleaned);
        if (Array.isArray(arr)) {
          generated = arr
            .filter((q: any) => q?.questionText && Array.isArray(q?.options) && q.options.length >= 2)
            .slice(0, count)
            .map((q: any) => ({
              questionText: String(q.questionText),
              options: q.options.map((o: any) => String(o)).slice(0, 6),
              correctAnswerIndex: Number.isInteger(q.correctAnswerIndex) ? Math.min(Math.max(q.correctAnswerIndex, 0), q.options.length - 1) : 0,
              explanation: String(q.explanation || ''),
            }));
        }
      }
    }

    if (generated.length === 0) {
      provider = 'rule-based';
      const sentences = text
        .split(/[.!?]\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 25 && s.length <= 220);
      for (const s of sentences.slice(0, count)) {
        const words = s.split(/\s+/).filter((w) => w.length >= 5 && /^[a-zA-Z]+$/.test(w));
        if (words.length === 0) continue;
        const answer = words[Math.floor(words.length / 2)];
        const blanked = s.replace(answer, '______');
        const options = [answer, 'None of the above', 'Not specified', 'All of the above'];
        generated.push({
          questionText: `Fill in the blank: ${blanked}`,
          options,
          correctAnswerIndex: 0,
          explanation: `Original statement: ${s}`,
        });
      }
    }

    if (generated.length === 0) {
      res.status(400).json({ success: false, error: 'Could not generate questions from the provided text.' });
      return;
    }

    const savedIds: string[] = [];
    if (saveToBank) {
      for (const q of generated) {
        const id = uuidv4();
        await execute(
          `INSERT INTO question_bank (id, organization_id, topic, difficulty, question_text, options, correct_answer, marks, negative_marks, explanation, created_by)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, 1, 0, $8, $9)`,
          [id, orgId, topic, difficulty, q.questionText, JSON.stringify(q.options), q.options[q.correctAnswerIndex], q.explanation, req.user!.userId]
        );
        savedIds.push(id);
      }
    }

    res.status(201).json({ success: true, data: { provider, count: generated.length, savedIds, questions: generated } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Auto-quiz generation failed.' });
  }
});

export default router;
