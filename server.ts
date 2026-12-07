import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const NODE_ENV = process.env.NODE_ENV ?? 'development';
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? '';

const ALLOWED_MEDIA_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/ogg',
]);

const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;
const INLINE_THRESHOLD_BYTES = 16 * 1024 * 1024;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createAiRateLimiter(maxRequests: number, windowMs: number) {
  const hitsByIp = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hitsByIp.get(ip) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Rate limit exceeded for AI analysis endpoints. Please wait a few minutes and try again.',
      });
      return;
    }

    recent.push(now);
    hitsByIp.set(ip, recent);

    if (hitsByIp.size > 1000) {
      for (const [key, timestamps] of hitsByIp.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hitsByIp.delete(key);
        }
      }
    }

    next();
  };
}

function scrubPiiText(text: string): { scrubbed: string; redactionCount: number } {
  const rules: Array<{ pattern: RegExp; replacement: string }> = [
    {
      pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      replacement: '[REDACTED_EMAIL]',
    },
    {
      pattern: /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){2,7}(?:[ -]?[A-Z0-9]{1,4})?\b/g,
      replacement: '[REDACTED_IBAN]',
    },
    {
      pattern: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
      replacement: '[REDACTED_CARD]',
    },
    {
      pattern:
        /(?<!\w)(?:\+(?:44|3[0-9]|4[0-9])[\s.-]?(?:\(0\)[\s.-]?)?(?:\d[\s.-]?){8,11}\d|0(?:7\d{3}|1\d{3}|2\d{2}|3\d{2}|8\d{2})[\s.-]?\d{3}[\s.-]?\d{3,4})(?!\w)/g,
      replacement: '[REDACTED_PHONE]',
    },
  ];
  let scrubbed = text;
  let redactionCount = 0;
  for (const rule of rules) {
    scrubbed = scrubbed.replace(rule.pattern, () => {
      redactionCount += 1;
      return rule.replacement;
    });
  }
  return { scrubbed, redactionCount };
}

function normalizeMimeType(rawMime: string, originalName: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (ALLOWED_MEDIA_MIME_TYPES.has(base)) {
    if (base === 'audio/mp3') return 'audio/mpeg';
    if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
    if (base === 'audio/x-m4a') return 'audio/mp4';
    return base;
  }
  const ext = path.extname(originalName).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  return base;
}

function verifyStripeSignature(rawBody: string, signatureHeader: string, secret: string): boolean {
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((pair) => {
      const [key, value] = pair.split('=');
      return [key?.trim(), value?.trim()];
    })
  );

  const timestamp = parts.t;
  const expectedSig = parts.v1;
  if (!timestamp || !expectedSig) return false;

  const signedPayload = `${timestamp}.${rawBody}`;
  const computed = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');

  const computedBuf = Buffer.from(computed, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (computedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(computedBuf, expectedBuf);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const normalized = normalizeMimeType(file.mimetype || '', file.originalname || '');
    if (!ALLOWED_MEDIA_MIME_TYPES.has(normalized)) {
      cb(new Error('Unsupported media format. Upload MP4, WebM, MOV, MP3, WAV, M4A, or OGG.'));
      return;
    }
    cb(null, true);
  },
});

const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    durationLabel: { type: Type.STRING, description: 'Estimated recording duration like 03:42 or 12 min.' },
    summary: { type: Type.STRING, description: 'Concise 2-3 sentence UX research synthesis in British English.' },
    transcript: {
      type: Type.STRING,
      description: 'Verbatim timestamped transcript with speaker labels such as [00:12] Participant: ...',
    },
    chapters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          time: { type: Type.STRING, description: 'MM:SS timestamp' },
          startSeconds: { type: Type.NUMBER },
          label: { type: Type.STRING, description: 'Short chapter title' },
          speaker: { type: Type.STRING },
          quote: { type: Type.STRING, description: 'Verbatim quote from this moment' },
        },
      },
    },
    themes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          count: { type: Type.INTEGER },
          sentiment: { type: Type.STRING, enum: ['Positive', 'Neutral', 'Negative'] },
        },
      },
    },
    insights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Critical', 'Opportunity', 'Positive'] },
          clipTime: { type: Type.STRING },
          mentions: { type: Type.INTEGER },
        },
      },
    },
  },
};

interface AnalyzedChapter {
  id: string;
  time: string;
  startSeconds: number;
  label: string;
  speaker: string;
  quote: string;
}

interface AnalyzedTheme {
  name: string;
  count: number;
  sentiment: 'Positive' | 'Neutral' | 'Negative';
}

interface AnalyzedInsight {
  title: string;
  description: string;
  severity: 'Critical' | 'Opportunity' | 'Positive';
  clipTime: string;
  mentions: number;
}

interface AnalyzedPayload {
  durationLabel?: string;
  summary?: string;
  transcript?: string;
  chapters?: AnalyzedChapter[];
  themes?: AnalyzedTheme[];
  insights?: AnalyzedInsight[];
}

function sanitizeAnalysisResult(
  raw: AnalyzedPayload,
  fallbackParticipant: string,
  extraRedactions = 0
) {
  let totalRedactions = extraRedactions;
  const scrub = (s: string, fallback = '') => {
    const res = scrubPiiText(s || fallback);
    totalRedactions += res.redactionCount;
    return res.scrubbed;
  };

  const chapters = (Array.isArray(raw.chapters) ? raw.chapters : [])
    .slice(0, 8)
    .map((ch, idx) => ({
      id: (ch.id || `ch-${idx + 1}`).slice(0, 40),
      time: (ch.time || '00:00').slice(0, 20),
      startSeconds: Math.max(0, Math.round(Number(ch.startSeconds) || 0)),
      label: scrub(ch.label || `Moment ${idx + 1}`).slice(0, 160),
      speaker: scrub(ch.speaker || fallbackParticipant).slice(0, 120),
      quote: scrub(ch.quote || 'Observation noted in recording.').slice(0, 1000),
    }));

  const themes = (Array.isArray(raw.themes) ? raw.themes : [])
    .slice(0, 8)
    .map((th) => {
      const sentiment: 'Positive' | 'Neutral' | 'Negative' =
        th.sentiment === 'Positive' || th.sentiment === 'Negative' ? th.sentiment : 'Neutral';
      return {
        name: scrub(th.name || 'Usability Theme').slice(0, 120),
        count: Math.max(1, Math.min(999, Math.round(Number(th.count) || 1))),
        sentiment,
      };
    });

  const insights = (Array.isArray(raw.insights) ? raw.insights : [])
    .slice(0, 6)
    .map((ins) => {
      const severity: 'Critical' | 'Opportunity' | 'Positive' =
        ins.severity === 'Critical' || ins.severity === 'Positive' ? ins.severity : 'Opportunity';
      return {
        title: scrub(ins.title || 'Observed friction point').slice(0, 200),
        description: scrub(ins.description || 'Evidence extracted from session recording.').slice(0, 1500),
        severity,
        clipTime: (ins.clipTime || chapters[0]?.time || '00:00').slice(0, 20),
        mentions: Math.max(1, Math.min(999, Math.round(Number(ins.mentions) || 1))),
      };
    });

  const summary = scrub(
    raw.summary || 'Session recording transcribed and synthesised for research review.'
  ).slice(0, 2000);
  const transcript = scrub(
    raw.transcript || 'No spoken dialogue was detected in the uploaded media.'
  ).slice(0, 20000);

  return {
    durationLabel: (raw.durationLabel || 'Uploaded Clip').slice(0, 40),
    summary,
    transcript,
    chapters,
    themes,
    insights,
    piiRedactedCount: totalRedactions,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Stripe webhook requires raw Buffer before express.json()
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const signature = req.headers['stripe-signature'];

    if (STRIPE_WEBHOOK_SECRET) {
      if (
        typeof signature !== 'string' ||
        !verifyStripeSignature(rawBody, signature, STRIPE_WEBHOOK_SECRET)
      ) {
        res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
        return;
      }
    }

    try {
      const event = JSON.parse(rawBody || '{}') as { id?: string; type?: string };
      if (!event.type) {
        res.status(400).json({ error: 'Invalid Stripe event payload.' });
        return;
      }
      res.status(200).json({
        received: true,
        eventId: event.id ?? null,
        eventType: event.type,
        stripeConfigured: Boolean(STRIPE_SECRET_KEY),
      });
    } catch {
      res.status(400).json({ error: 'Malformed JSON body.' });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  const aiRateLimiter = createAiRateLimiter(15, 15 * 60 * 1000);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'lynda-plus-api',
      timestamp: new Date().toISOString(),
      env: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        stripeConfigured: Boolean(STRIPE_SECRET_KEY),
      },
    });
  });

  app.post('/api/bias-audit', aiRateLimiter, async (req, res) => {
    const body = (req.body || {}) as { questions?: unknown; text?: unknown };
    const inputQuestions = Array.isArray(body.questions)
      ? body.questions.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      : typeof body.text === 'string' && body.text.trim().length > 0
        ? [body.text.trim()]
        : [];

    if (inputQuestions.length === 0) {
      res.status(400).json({ error: 'Provide either "questions" (string[]) or "text" (string).' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets.',
      });
      return;
    }

    try {
      const prompt = [
        'You are a UX research methodologist writing in British English.',
        'Audit each interview question for leading phrasing, confirmation bias, or double-barrelled questions.',
        'Provide a neutrality score (0-100), category, concise explanation, and a neutral rewrite.',
        '',
        ...inputQuestions.slice(0, 20).map((q, i) => `${i + 1}. ${q}`),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                score: { type: Type.INTEGER },
                status: { type: Type.STRING, enum: ['neutral', 'warning', 'biased'] },
                category: { type: Type.STRING },
                explanation: { type: Type.STRING },
                rewrite: { type: Type.STRING },
              },
            },
          },
        },
      });

      const findings = JSON.parse((response.text ?? '[]').trim());
      res.json({
        provider: 'gemini-4-hydrogen',
        auditedCount: inputQuestions.length,
        findings,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to run Gemini bias audit.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/synthesize', aiRateLimiter, async (req, res) => {
    const body = (req.body || {}) as {
      projectId?: string;
      studyName?: string;
      participantName?: string;
      transcript?: string;
    };

    if (!body.transcript || typeof body.transcript !== 'string' || !body.transcript.trim()) {
      res.status(400).json({ error: 'Field "transcript" (non-empty string) is required.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets.',
      });
      return;
    }

    const { scrubbed: cleanTranscript, redactionCount } = scrubPiiText(body.transcript.slice(0, 30000));
    const participantName =
      typeof body.participantName === 'string' && body.participantName.trim()
        ? body.participantName.trim().slice(0, 120)
        : 'Participant';
    const studyName =
      typeof body.studyName === 'string' && body.studyName.trim()
        ? body.studyName.trim().slice(0, 160)
        : 'UX Research Study';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `You are a senior UX researcher writing in British English for the study "${studyName}".`,
          `Synthesise this transcript from ${participantName} into a brief executive summary, up to 6 key chapters with MM:SS timestamps, thematic counts, and up to 5 concrete UX insights.`,
          'Only cite observations grounded in the transcript.',
          '',
          cleanTranscript,
        ].join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as AnalyzedPayload;
      const sanitized = sanitizeAnalysisResult(
        { ...parsed, transcript: parsed.transcript || cleanTranscript },
        participantName,
        redactionCount
      );

      res.json({
        provider: 'gemini-4-hydrogen',
        projectId: body.projectId ?? null,
        ...sanitized,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to synthesise transcript.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/sessions/analyze-media', aiRateLimiter, (req, res, next) => {
    upload.single('media')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Invalid file upload.';
        const status = message.toLowerCase().includes('file too large') ? 413 : 400;
        res.status(status).json({ error: message });
        return;
      }
      next();
    });
  }, async (req, res) => {
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: 'Attach a non-empty video or audio recording in field "media".' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets.',
      });
      return;
    }

    const mimeType = normalizeMimeType(file.mimetype || '', file.originalname || '');
    const studyName =
      typeof req.body?.studyName === 'string' && req.body.studyName.trim()
        ? req.body.studyName.trim().slice(0, 160)
        : 'UX Research Study';
    const studyObjective =
      typeof req.body?.studyObjective === 'string' && req.body.studyObjective.trim()
        ? req.body.studyObjective.trim().slice(0, 800)
        : '';
    const participantName =
      typeof req.body?.participantName === 'string' && req.body.participantName.trim()
        ? req.body.participantName.trim().slice(0, 120)
        : 'Participant';

    let tempFilePath: string | null = null;
    let uploadedFileName: string | null = null;

    try {
      let mediaPart:
        | { inlineData: { mimeType: string; data: string } }
        | { fileData: { mimeType: string; fileUri: string } };

      if (file.buffer.length <= INLINE_THRESHOLD_BYTES) {
        mediaPart = {
          inlineData: {
            mimeType,
            data: file.buffer.toString('base64'),
          },
        };
      } else {
        const safeExt = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
        tempFilePath = path.join(os.tmpdir(), `lyndaplus-${crypto.randomUUID()}${safeExt}`);
        await fs.writeFile(tempFilePath, file.buffer);

        const uploaded = await ai.files.upload({
          file: tempFilePath,
          config: { mimeType },
        });
        uploadedFileName = uploaded.name ?? null;

        let activeFile = uploaded;
        for (let attempt = 0; attempt < 24 && activeFile.state === 'PROCESSING'; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          if (!activeFile.name) break;
          activeFile = await ai.files.get({ name: activeFile.name });
        }

        if (activeFile.state === 'FAILED' || !activeFile.uri) {
          throw new Error('Gemini media processing failed for this recording.');
        }

        mediaPart = {
          fileData: {
            mimeType: activeFile.mimeType || mimeType,
            fileUri: activeFile.uri,
          },
        };
      }

      if (mimeType.startsWith('audio/')) {
        // Step 1: Dedicated verbatim transcription with gemini-3.5-transcribe
        const transcriptResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              mediaPart,
              {
                text: `Transcribe this UX research audio recording verbatim with speaker labels and MM:SS timestamps where discernible. Participant name: ${participantName}.`,
              },
            ],
          },
        });

        const rawTranscript = (transcriptResp.text ?? '').trim();
        const { scrubbed: cleanTranscript, redactionCount } = scrubPiiText(
          rawTranscript || 'No spoken audio detected.'
        );

        // Step 2: Structured UX synthesis with gemini-4-hydrogen
        const synthResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            `You are a senior UX researcher writing in British English for study "${studyName}".`,
            studyObjective ? `Study objective: ${studyObjective}` : '',
            `Analyse the following transcript from ${participantName} into durationLabel, summary, timestamped transcript, up to 6 video/audio chapters, thematic breakdown, and concrete UX insights.`,
            '',
            cleanTranscript,
          ]
            .filter(Boolean)
            .join('\n'),
          config: {
            responseMimeType: 'application/json',
            responseSchema: ANALYSIS_RESPONSE_SCHEMA,
          },
        });

        const parsed = JSON.parse((synthResp.text ?? '{}').trim()) as AnalyzedPayload;
        const sanitized = sanitizeAnalysisResult(
          { ...parsed, transcript: parsed.transcript || cleanTranscript },
          participantName,
          redactionCount
        );

        res.json({
          provider: 'gemini-3.5-transcribe + gemini-4-hydrogen',
          fileName: file.originalname,
          mimeType,
          ...sanitized,
        });
        return;
      }

      // Multimodal video transcription + UX synthesis
      const videoResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            mediaPart,
            {
              text: [
                `You are a senior UX researcher writing in British English for study "${studyName}".`,
                studyObjective ? `Study objective: ${studyObjective}` : '',
                `Watch and listen to this research recording featuring ${participantName}.`,
                '1) Produce a verbatim timestamped transcript ([MM:SS] Speaker: ...).',
                '2) Write a concise 2-3 sentence synthesis summary.',
                '3) Extract up to 6 key timestamped chapters with exact startSeconds and verbatim quotes.',
                '4) Extract thematic counts with Positive/Neutral/Negative sentiment.',
                '5) Extract up to 5 actionable UX insights (Critical, Opportunity, or Positive).',
                'Only report behaviour and speech actually present in the recording.',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const parsed = JSON.parse((videoResp.text ?? '{}').trim()) as AnalyzedPayload;
      const sanitized = sanitizeAnalysisResult(parsed, participantName);

      res.json({
        provider: 'gemini-4-hydrogen',
        fileName: file.originalname,
        mimeType,
        ...sanitized,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to transcribe and synthesise media.';
      res.status(502).json({ error: message });
    } finally {
      if (tempFilePath) {
        await fs.unlink(tempFilePath).catch(() => undefined);
      }
      if (uploadedFileName) {
        await ai.files.delete({ name: uploadedFileName }).catch(() => undefined);
      }
    }
  });

  // Figma Prototype & Frame Importer Proxy (strictly figma.com HTTPS + server/header token)
  app.post('/api/figma/import', aiRateLimiter, async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.figmaUrl === 'string' ? req.body.figmaUrl.trim() : '';
    if (!rawUrl || rawUrl.length > 1024) {
      res.status(400).json({ error: 'Please provide a valid Figma prototype or design URL.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL format. Expected https://www.figma.com/design/...' });
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();
    if (parsedUrl.protocol !== 'https:' || (host !== 'figma.com' && host !== 'www.figma.com')) {
      res.status(400).json({
        error: 'Only HTTPS links hosted on figma.com or www.figma.com are supported.',
      });
      return;
    }

    const pathMatch = parsedUrl.pathname.match(
      /^\/(?:file|design|proto)\/([a-zA-Z0-9]+)(?:\/branch\/([a-zA-Z0-9]+))?/
    );
    if (!pathMatch) {
      res.status(400).json({
        error: 'Could not extract a Figma file key. Expected a /file/, /design/, or /proto/ URL.',
      });
      return;
    }

    const fileKey = pathMatch[2] || pathMatch[1];
    const requestedNodeRaw = parsedUrl.searchParams.get('node-id')?.trim() || '';
    const requestedNodeId = requestedNodeRaw ? requestedNodeRaw.replace(/-/g, ':') : '';

    const headerToken = req.header('x-figma-token')?.trim() || '';
    const envToken = process.env.FIGMA_ACCESS_TOKEN?.trim() || '';
    const figmaToken = headerToken || envToken;

    if (!figmaToken) {
      res.status(400).json({
        error:
          'Figma access token required. Paste a Personal Access Token (session-only) or configure FIGMA_ACCESS_TOKEN on the server.',
      });
      return;
    }

    try {
      const fileResp = await fetch(
        `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=2`,
        {
          headers: { 'X-Figma-Token': figmaToken },
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!fileResp.ok) {
        if (fileResp.status === 403) {
          res.status(403).json({ error: 'Figma rejected the access token (403 Forbidden).' });
          return;
        }
        if (fileResp.status === 404) {
          res.status(404).json({ error: 'Figma file not found or not accessible with this token.' });
          return;
        }
        res.status(502).json({ error: `Figma API returned HTTP ${fileResp.status}.` });
        return;
      }

      interface FigmaNode {
        id?: string;
        name?: string;
        type?: string;
        children?: FigmaNode[];
      }
      const fileJson = (await fileResp.json()) as {
        name?: string;
        thumbnailUrl?: string;
        document?: { children?: FigmaNode[] };
      };

      const candidates: Array<{ nodeId: string; name: string; pageName: string }> = [];
      const seenIds = new Set<string>();

      const pushCandidate = (nodeId: string, name: string, pageName: string) => {
        if (!nodeId || seenIds.has(nodeId)) return;
        seenIds.add(nodeId);
        candidates.push({ nodeId, name: name || 'Untitled Frame', pageName: pageName || 'Page' });
      };

      const pages = Array.isArray(fileJson.document?.children) ? fileJson.document.children : [];
      if (requestedNodeId) {
        let matchedName = `Selected Frame (${requestedNodeId})`;
        let matchedPage = 'Target Node';
        for (const page of pages) {
          const children = Array.isArray(page.children) ? page.children : [];
          const hit = children.find((c) => c.id === requestedNodeId);
          if (hit) {
            matchedName = hit.name || matchedName;
            matchedPage = page.name || matchedPage;
            break;
          }
        }
        pushCandidate(requestedNodeId, matchedName, matchedPage);
      }

      for (const page of pages) {
        const pageName = page.name || 'Page';
        const children = Array.isArray(page.children) ? page.children : [];
        for (const child of children) {
          if (
            child.id &&
            (child.type === 'FRAME' || child.type === 'COMPONENT' || child.type === 'SECTION')
          ) {
            pushCandidate(child.id, child.name || 'Frame', pageName);
            if (candidates.length >= 8) break;
          }
        }
        if (candidates.length >= 8) break;
      }

      let renderedImages: Record<string, string | null> = {};
      if (candidates.length > 0) {
        const idsParam = candidates.map((c) => c.nodeId).join(',');
        const imgResp = await fetch(
          `https://api.figma.com/v1/images/${encodeURIComponent(fileKey)}?ids=${encodeURIComponent(idsParam)}&format=png&scale=2`,
          {
            headers: { 'X-Figma-Token': figmaToken },
            signal: AbortSignal.timeout(20000),
          }
        );
        if (imgResp.ok) {
          const imgJson = (await imgResp.json()) as { images?: Record<string, string | null> };
          renderedImages = imgJson.images ?? {};
        }
      }

      const frames = candidates
        .map((c) => ({
          nodeId: c.nodeId,
          name: c.name,
          pageName: c.pageName,
          imageUrl: renderedImages[c.nodeId] || '',
        }))
        .filter((f) => typeof f.imageUrl === 'string' && f.imageUrl.startsWith('https://'));

      if (frames.length === 0 && typeof fileJson.thumbnailUrl === 'string' && fileJson.thumbnailUrl.startsWith('https://')) {
        frames.push({
          nodeId: requestedNodeId || '0:1',
          name: `${fileJson.name || 'Figma File'} Preview`,
          pageName: 'Overview',
          imageUrl: fileJson.thumbnailUrl,
        });
      }

      if (frames.length === 0) {
        res.status(422).json({
          error: 'No top-level frames or renderable preview images were found in this Figma file.',
        });
        return;
      }

      res.json({
        fileKey,
        fileName: fileJson.name || 'Figma Prototype',
        thumbnailUrl:
          typeof fileJson.thumbnailUrl === 'string' && fileJson.thumbnailUrl.startsWith('https://')
            ? fileJson.thumbnailUrl
            : frames[0].imageUrl,
        normalizedUrl: parsedUrl.toString(),
        frames,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Figma API at this time.';
      res.status(502).json({ error: message });
    }
  });

  // Error handler for unexpected Express errors on /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  if (NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[lynda-plus] Server listening on http://0.0.0.0:${PORT} (${NODE_ENV})`);
  });
}

void startServer();
