import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 3001);
const GEMINI_API_KEY = process.env.GEMINI_API_KEY ?? '';
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? '';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '*';

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Stripe-Signature');
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readRawBody(req: IncomingMessage, maxBytes = 1_048_576): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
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

async function callGemini(prompt: string): Promise<string | null> {
  if (!GEMINI_API_KEY) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
}

async function handleBiasAudit(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const raw = await readRawBody(req);
  const body = JSON.parse(raw || '{}') as { questions?: string[]; text?: string };
  const inputQuestions = Array.isArray(body.questions)
    ? body.questions
    : body.text
      ? [body.text]
      : [];

  if (inputQuestions.length === 0) {
    sendJson(res, 400, { error: 'Provide either "questions" (string[]) or "text" (string).' });
    return;
  }

  if (GEMINI_API_KEY) {
    const prompt = [
      'You are a UX research methodologist using British English.',
      'Audit the following interview questions for leading language, double-barrelled phrasing, or confirmation bias.',
      'Return concise, neutral rewrites.',
      '',
      ...inputQuestions.map((q, i) => `${i + 1}. ${q}`),
    ].join('\n');

    const analysis = await callGemini(prompt);
    sendJson(res, 200, {
      provider: 'gemini',
      auditedCount: inputQuestions.length,
      analysis,
    });
    return;
  }

  const findings = inputQuestions.map((question) => {
    const lower = question.toLowerCase();
    const flags: string[] = [];
    if (/\b(don't you|wouldn't you|obviously|clearly|easy|simple|love|hate)\b/.test(lower)) {
      flags.push('Potentially leading or loaded phrasing');
    }
    if (/\band\b/.test(lower) && question.includes('?')) {
      flags.push('May be double-barrelled — consider splitting into two questions');
    }
    return {
      question,
      status: flags.length > 0 ? 'review' : 'neutral',
      flags,
    };
  });

  sendJson(res, 200, {
    provider: 'local-heuristic',
    auditedCount: findings.length,
    findings,
  });
}

async function handleSynthesize(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const raw = await readRawBody(req);
  const body = JSON.parse(raw || '{}') as { projectId?: string; transcript?: string };

  if (!body.transcript || typeof body.transcript !== 'string') {
    sendJson(res, 400, { error: 'Field "transcript" (string) is required.' });
    return;
  }

  if (GEMINI_API_KEY) {
    const prompt = [
      'You are a senior UX researcher writing in British English.',
      'Synthesise the following participant transcript into key themes, friction points, and actionable recommendations.',
      '',
      body.transcript,
    ].join('\n');

    const summary = await callGemini(prompt);
    sendJson(res, 200, {
      provider: 'gemini',
      projectId: body.projectId ?? null,
      summary,
    });
    return;
  }

  const wordCount = body.transcript.trim().split(/\s+/).filter(Boolean).length;
  sendJson(res, 200, {
    provider: 'local-fallback',
    projectId: body.projectId ?? null,
    summary: `Received ${wordCount} words for synthesis. Configure GEMINI_API_KEY on Coolify to enable live AI synthesis.`,
  });
}

async function handleStripeWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const raw = await readRawBody(req);
  const signature = req.headers['stripe-signature'];

  if (STRIPE_WEBHOOK_SECRET) {
    if (typeof signature !== 'string' || !verifyStripeSignature(raw, signature, STRIPE_WEBHOOK_SECRET)) {
      sendJson(res, 400, { error: 'Invalid Stripe webhook signature.' });
      return;
    }
  }

  const event = JSON.parse(raw || '{}') as { id?: string; type?: string };
  if (!event.type) {
    sendJson(res, 400, { error: 'Invalid Stripe event payload.' });
    return;
  }

  sendJson(res, 200, {
    received: true,
    eventId: event.id ?? null,
    eventType: event.type,
    stripeConfigured: Boolean(STRIPE_SECRET_KEY),
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'lynda-plus-api',
        timestamp: new Date().toISOString(),
        env: {
          geminiConfigured: Boolean(GEMINI_API_KEY),
          stripeConfigured: Boolean(STRIPE_SECRET_KEY),
        },
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/bias-audit') {
      await handleBiasAudit(req, res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/synthesize') {
      await handleSynthesize(req, res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/stripe/webhook') {
      await handleStripeWebhook(req, res);
      return;
    }

    sendJson(res, 404, { error: `Route not found: ${req.method} ${url.pathname}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    const status = message === 'Payload too large' ? 413 : 500;
    sendJson(res, status, { error: message });
  }
});

server.listen(PORT, () => {
  console.log(`[lynda-plus-api] Listening on http://0.0.0.0:${PORT}`);
});
