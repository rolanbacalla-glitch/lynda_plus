import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import nodemailer from 'nodemailer';
import {
  getApp as getAdminApp,
  getApps as getAdminApps,
  initializeApp as initializeAdminApp,
} from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const NODE_ENV = process.env.NODE_ENV ?? 'development';
const ROOT_ADMIN_EMAIL = 'rolan.bacalla@gmail.com';

type StripeKeyDiagnosticReason =
  | 'ready'
  | 'missing'
  | 'key_id_not_secret'
  | 'publishable_key'
  | 'invalid_format';

function getStripeSecretKey(): string {
  return process.env.STRIPE_SECRET_KEY?.trim() || '';
}

function getStripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
}

function inspectStripeSecretKey(): {
  configured: boolean;
  reason: StripeKeyDiagnosticReason;
  key: string;
  message: string;
} {
  const key = getStripeSecretKey();
  if (!key) {
    return {
      configured: false,
      reason: 'missing',
      key: '',
      message:
        'Live card checkout is unavailable because STRIPE_SECRET_KEY is not set in Environment Secrets. Add a Stripe secret key (sk_test_... or sk_live_...), or redeem a Voucher Code below.',
    };
  }
  if (key.startsWith('mk_')) {
    return {
      configured: false,
      reason: 'key_id_not_secret',
      key: '',
      message:
        'STRIPE_SECRET_KEY currently holds a Stripe key ID (mk_...) rather than a secret key. Replace it in Environment Secrets with the secret key starting with sk_test_, sk_live_, or rk_..., or use a Voucher Code below.',
    };
  }
  if (key.startsWith('pk_')) {
    return {
      configured: false,
      reason: 'publishable_key',
      key: '',
      message:
        'STRIPE_SECRET_KEY currently holds a publishable key (pk_...). Replace it with your server-side secret key (sk_test_... or sk_live_...) in Environment Secrets.',
    };
  }
  if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]{12,}$/.test(key)) {
    return {
      configured: false,
      reason: 'invalid_format',
      key: '',
      message:
        'STRIPE_SECRET_KEY does not match a valid Stripe secret key format (sk_test_..., sk_live_..., or rk_...). Check Environment Secrets.',
    };
  }
  return {
    configured: true,
    reason: 'ready',
    key,
    message: '',
  };
}

let FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || '';
let FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID?.trim() || '';
try {
  const rawFirebaseCfg = fsSync.readFileSync(
    path.join(__dirname, 'firebase-applet-config.json'),
    'utf8'
  );
  const parsedFirebaseCfg = JSON.parse(rawFirebaseCfg) as {
    projectId?: unknown;
    firestoreDatabaseId?: unknown;
  };
  if (!FIREBASE_PROJECT_ID && typeof parsedFirebaseCfg.projectId === 'string') {
    FIREBASE_PROJECT_ID = parsedFirebaseCfg.projectId.trim();
  }
  if (!FIREBASE_DATABASE_ID && typeof parsedFirebaseCfg.firestoreDatabaseId === 'string') {
    FIREBASE_DATABASE_ID = parsedFirebaseCfg.firestoreDatabaseId.trim();
  }
} catch {
  // Keep env-provided FIREBASE_PROJECT_ID / FIREBASE_DATABASE_ID values if present
}

function getFirebaseAdminApp() {
  if (!FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID === 'remixed-project-id') {
    return null;
  }
  return getAdminApps().length
    ? getAdminApp()
    : initializeAdminApp({ projectId: FIREBASE_PROJECT_ID });
}

function getFirebaseAdminAuth() {
  const adminApp = getFirebaseAdminApp();
  return adminApp ? getAdminAuth(adminApp) : null;
}

function getFirebaseAdminDb() {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return null;
  if (FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)') {
    return getAdminFirestore(adminApp, FIREBASE_DATABASE_ID);
  }
  return getAdminFirestore(adminApp);
}

async function verifyAdminCaller(
  req: Request
): Promise<{ decoded: DecodedIdToken } | { status: number; error: string }> {
  const authHeader = req.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    return { status: 401, error: 'Authentication required.' };
  }
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) {
    return { status: 503, error: 'Firebase Admin SDK is not configured.' };
  }
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    return { status: 401, error: 'Invalid or expired authentication token.' };
  }
  if (decoded.email_verified !== true) {
    return { status: 403, error: 'Verified email is required for administrator actions.' };
  }
  const callerEmail = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  if (callerEmail === ROOT_ADMIN_EMAIL) {
    return { decoded };
  }
  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return { status: 403, error: 'Administrator access denied.' };
  }
  try {
    const snap = await adminDb.collection('admins').doc(decoded.uid).get();
    if (snap.exists && snap.data()?.role === 'Admin') {
      return { decoded };
    }
  } catch {
    // Do not fail open if delegated admin check fails
  }
  return { status: 403, error: 'Administrator privileges required.' };
}

async function verifySignedInCaller(
  req: Request
): Promise<{ decoded: DecodedIdToken } | { status: number; error: string }> {
  const authHeader = req.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    return { status: 401, error: 'Sign in with a verified account to continue.' };
  }
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) {
    return { status: 503, error: 'Firebase Authentication is not configured on the server.' };
  }
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    return { status: 401, error: 'Invalid or expired authentication session. Please sign in again.' };
  }
  if (decoded.email_verified !== true) {
    return { status: 403, error: 'Verify your email address to use this workspace feature.' };
  }
  return { decoded };
}

function isAdminIamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('insufficient-permission') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('credential')
  );
}

async function isCallerAdminServerSide(decoded: DecodedIdToken): Promise<boolean> {
  const callerEmail = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  if (callerEmail === ROOT_ADMIN_EMAIL) return true;
  const adminDb = getFirebaseAdminDb();
  if (!adminDb) return false;
  try {
    const snap = await adminDb.collection('admins').doc(decoded.uid).get();
    return snap.exists && snap.data()?.role === 'Admin';
  } catch {
    return false;
  }
}

async function creditSynthesisHoursServerSide(params: {
  uid: string;
  email: string;
  displayName: string;
  hours: number;
  amountGbp: number;
  packName: string;
  kind: 'Credit Pack' | 'Voucher Redemption';
  reference: string;
  dedupeRecordId?: string;
}): Promise<{ serverCredited: boolean; alreadyRecorded?: boolean; iamRequired?: boolean }> {
  const adminDb = getFirebaseAdminDb();
  if (!adminDb) return { serverCredited: false };

  const safeHours = Math.max(0, Math.min(1000000, Number(params.hours.toFixed(1))));
  const cleanEmail = (params.email || 'workspace@lyndaplus.app').trim().slice(0, 160);
  const cleanName = (params.displayName || cleanEmail.split('@')[0] || 'Workspace Member').trim().slice(0, 120);

  try {
    const recordId = params.dedupeRecordId
      ? params.dedupeRecordId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120)
      : `bill_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const result = await adminDb.runTransaction(async (tx) => {
      const recordRef = adminDb.collection('billingRecords').doc(recordId);
      if (params.dedupeRecordId) {
        const existingRecord = await tx.get(recordRef);
        if (existingRecord.exists) {
          return { serverCredited: true, alreadyRecorded: true };
        }
      }

      const isRoot = cleanEmail.toLowerCase() === ROOT_ADMIN_EMAIL;
      const adminSnap = isRoot
        ? null
        : await tx.get(adminDb.collection('admins').doc(params.uid));
      const callerIsAdmin = isRoot || (Boolean(adminSnap?.exists) && adminSnap?.data()?.role === 'Admin');

      if (callerIsAdmin) {
        const settingsRef = adminDb.collection('workspaceSettings').doc('global');
        const settingsSnap = await tx.get(settingsRef);
        const currentPool = Number(settingsSnap.data()?.synthesisHoursPool ?? 12.4);
        const nextPool = Math.min(1000000, Number((currentPool + safeHours).toFixed(1)));
        if (settingsSnap.exists) {
          tx.update(settingsRef, {
            synthesisHoursPool: nextPool,
            updatedBy: cleanEmail,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(settingsRef, {
            samlSsoEnforced: true,
            privacyShieldDefault: true,
            dataResidency: 'EU-West (London)',
            britishSpellingDefault: true,
            autoCorrectEnabledDefault: true,
            synthesisHoursPool: nextPool,
            updatedBy: cleanEmail,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      } else {
        const userRef = adminDb.collection('userAccounts').doc(params.uid);
        const userSnap = await tx.get(userRef);
        if (userSnap.exists) {
          const currentQuota = Number(userSnap.data()?.hoursQuota ?? 0);
          const nextQuota = Math.min(1000000, Number((currentQuota + safeHours).toFixed(1)));
          tx.update(userRef, {
            hoursQuota: nextQuota,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(userRef, {
            uid: params.uid,
            email: cleanEmail,
            displayName: cleanName,
            role: 'Editor',
            status: 'Active',
            plan: 'Free',
            workgroupId: '',
            provider: 'firebase',
            emailVerified: true,
            hoursQuota: Math.min(1000000, Number((15 + safeHours).toFixed(1))),
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      tx.set(recordRef, {
        customerEmail: cleanEmail,
        workgroupName: '',
        packName: params.packName.slice(0, 120),
        kind: params.kind,
        amountGbp: Math.max(0, Number(params.amountGbp.toFixed(2))),
        hoursGranted: safeHours,
        status: params.kind === 'Voucher Redemption' ? 'Comp' : 'Paid',
        reference: params.reference.slice(0, 120),
        createdBy: cleanEmail,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { serverCredited: true, alreadyRecorded: false };
    });

    return result;
  } catch (err) {
    if (isAdminIamError(err)) {
      return { serverCredited: false, iamRequired: true };
    }
    throw err;
  }
}

type EmailProviderConfig =
  | { kind: 'resend'; apiKey: string; from: string }
  | {
      kind: 'smtp';
      host: string;
      port: number;
      secure: boolean;
      user: string;
      pass: string;
      from: string;
    };

function getEmailProviderConfig(): EmailProviderConfig | null {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const configuredFrom = process.env.EMAIL_FROM?.trim();
  if (resendKey) {
    return {
      kind: 'resend',
      apiKey: resendKey,
      from: configuredFrom || 'LyndaPlus <onboarding@resend.dev>',
    };
  }

  const smtpUser = process.env.SMTP_USER?.trim() || '';
  const smtpPass = process.env.SMTP_PASS?.trim() || '';
  if (!smtpUser || !smtpPass) {
    return null;
  }

  const isGmailUser = /@(gmail|googlemail)\.com$/i.test(smtpUser);
  const smtpHost = process.env.SMTP_HOST?.trim() || (isGmailUser ? 'smtp.gmail.com' : '');
  if (!smtpHost) {
    return null;
  }

  const rawPort = Number(
    process.env.SMTP_PORT?.trim() || (smtpHost === 'smtp.gmail.com' ? '465' : '587')
  );
  const port =
    Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? Math.round(rawPort) : 587;
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureEnv ? secureEnv === 'true' : port === 465;

  return {
    kind: 'smtp',
    host: smtpHost,
    port,
    secure,
    user: smtpUser,
    pass: smtpPass,
    from: configuredFrom || `LyndaPlus <${smtpUser}>`,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveSafeAppOrigin(req: Request): string {
  const configured = process.env.ALLOWED_ORIGIN?.trim();
  if (configured) {
    const validOrigins: string[] = [];
    for (const candidate of configured.split(',')) {
      const trimmed = candidate.trim();
      if (!trimmed) continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          validOrigins.push(parsed.origin);
        }
      } catch {
        // Ignore malformed entries
      }
    }
    if (validOrigins.length > 0) {
      const reqOrigin = req.get('origin')?.trim();
      if (reqOrigin && validOrigins.includes(reqOrigin)) {
        return reqOrigin;
      }
      return validOrigins[0];
    }
  }
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  if (rawHost && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
    const protoHeader = (req.get('x-forwarded-proto') || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(rawHost);
    const proto = protoHeader === 'http' && isLocalHost ? 'http' : 'https';
    return `${proto}://${rawHost}`;
  }
  return `http://localhost:${PORT}`;
}

function buildVerificationEmailContent(params: {
  displayName: string;
  email: string;
  actionUrl: string;
}): { subject: string; html: string; text: string } {
  const cleanName = (params.displayName || '').trim().slice(0, 80) || 'there';
  const safeName = escapeHtml(cleanName);
  const safeEmail = escapeHtml(params.email);
  const safeUrl = escapeHtml(params.actionUrl);

  const subject = 'Verify your email address — LyndaPlus';
  const text = [
    `Hi ${cleanName},`,
    '',
    `Confirm your email address (${params.email}) to activate your LyndaPlus research workspace.`,
    '',
    `Verify Email Address: ${params.actionUrl}`,
    '',
    'If you did not create a LyndaPlus account, you can safely ignore this email.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Verify Email Address</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f7;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;">
          <tr>
            <td style="padding:24px 32px 18px;border-bottom:1px solid #f3f4f6;">
              <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:#111827;">LyndaPlus</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700;color:#111827;">
                Verify your email address
              </h1>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">
                Hi ${safeName},
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#374151;">
                Please confirm <strong>${safeEmail}</strong> to approve your account and access your LyndaPlus research workspace.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                <tr>
                  <td align="center" style="border-radius:8px;background-color:#2563eb;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Verify Email Address
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#6b7280;">
                Trouble with the button? Select
                <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;font-weight:600;text-decoration:underline;">
                  Verify Email Address
                </a>
                to finish confirming your email.
              </p>
              <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#9ca3af;">
                If you did not create a LyndaPlus account, you can safely ignore this message.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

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

function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.API_KEY?.trim() ||
    ''
  );
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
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

interface OllamaConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
}

function getOllamaConfig(): OllamaConfig | null {
  const rawUrl = process.env.OLLAMA_BASE_URL?.trim() || '';
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    const baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/+$/, '');
    const model = process.env.OLLAMA_MODEL?.trim() || 'gemma4:12b';
    const apiKey = process.env.OLLAMA_API_KEY?.trim() || '';
    const parsedTimeout = Number(process.env.OLLAMA_TIMEOUT_MS);
    const timeoutMs =
      Number.isFinite(parsedTimeout) && parsedTimeout >= 5000 && parsedTimeout <= 300000
        ? Math.round(parsedTimeout)
        : 90000;
    return { baseUrl, model, apiKey, timeoutMs };
  } catch {
    return null;
  }
}

function resolveActiveAiProvider(): 'ollama' | 'gemini' | 'none' {
  const preference = (process.env.AI_PROVIDER?.trim().toLowerCase() || 'auto') as
    | 'ollama'
    | 'gemini'
    | 'auto';
  const hasOllama = Boolean(getOllamaConfig());
  const hasGemini = Boolean(getGeminiApiKey());

  if (preference === 'ollama') {
    return hasOllama ? 'ollama' : 'none';
  }
  if (preference === 'gemini') {
    return hasGemini ? 'gemini' : 'none';
  }
  // auto: prefer local Ollama when OLLAMA_BASE_URL is configured, otherwise Gemini
  if (hasOllama) return 'ollama';
  if (hasGemini) return 'gemini';
  return 'none';
}

function buildMissingAiProviderError(): string {
  const preference = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (preference === 'ollama') {
    return 'AI_PROVIDER is set to "ollama", but OLLAMA_BASE_URL is missing or invalid. Set OLLAMA_BASE_URL (e.g. http://192.168.1.189:11434) and OLLAMA_MODEL=gemma4:12b in your server environment variables.';
  }
  return 'No AI engine is configured on this server. Set OLLAMA_BASE_URL (e.g. http://192.168.1.189:11434 with OLLAMA_MODEL=gemma4:12b) or GEMINI_API_KEY in your host Environment Variables and restart/redeploy.';
}

function buildMissingGeminiKeyError(): string {
  return 'GEMINI_API_KEY is not configured on this server. Add GEMINI_API_KEY in your host Environment Variables or Environment Secrets and restart/redeploy.';
}

function stripJsonCodeFence(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function callOllamaJson<T>(params: {
  prompt: string;
  systemInstruction?: string;
  schema: Record<string, unknown>;
  imagesBase64?: string[];
}): Promise<{ data: T; provider: string }> {
  const cfg = getOllamaConfig();
  if (!cfg) {
    throw new Error('Ollama is not configured on this server.');
  }

  const messages: Array<{ role: 'system' | 'user'; content: string; images?: string[] }> = [];
  if (params.systemInstruction) {
    messages.push({ role: 'system', content: params.systemInstruction });
  }
  messages.push({
    role: 'user',
    content: params.prompt,
    ...(params.imagesBase64 && params.imagesBase64.length > 0
      ? { images: params.imagesBase64 }
      : {}),
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  let res: globalThis.Response;
  try {
    res = await fetch(`${cfg.baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        format: params.schema,
        messages,
        options: {
          temperature: 0.2,
        },
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new Error(
      isTimeout
        ? `Ollama (${cfg.model}) timed out after ${Math.round(cfg.timeoutMs / 1000)}s. Ensure the model is loaded or increase OLLAMA_TIMEOUT_MS.`
        : `Unable to connect to Ollama server (${cfg.model}). Verify OLLAMA_BASE_URL is reachable from the app container and Ollama is listening on 0.0.0.0:11434.`
    );
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    if (res.status === 404) {
      throw new Error(
        `Ollama model "${cfg.model}" was not found. Pull it on your server with: ollama pull ${cfg.model}`
      );
    }
    throw new Error(
      `Ollama returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 200)}` : ''}`
    );
  }

  const json = (await res.json()) as {
    message?: { content?: string };
    response?: string;
  };
  const rawContent = stripJsonCodeFence(json.message?.content ?? json.response ?? '{}');
  try {
    return {
      data: JSON.parse(rawContent) as T,
      provider: `ollama/${cfg.model}`,
    };
  } catch {
    throw new Error(`Ollama (${cfg.model}) returned non-JSON output. Please try again.`);
  }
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
  let timestamp = '';
  const signatures: string[] = [];
  for (const pair of signatureHeader.split(',')) {
    const [key, value] = pair.split('=');
    const trimmedKey = key?.trim();
    const trimmedVal = value?.trim();
    if (!trimmedKey || !trimmedVal) continue;
    if (trimmedKey === 't') {
      timestamp = trimmedVal;
    } else if (trimmedKey === 'v1') {
      signatures.push(trimmedVal);
    }
  }

  if (!timestamp || signatures.length === 0) return false;
  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs)) return false;
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - parsedTs);
  if (ageSeconds > 300) return false;

  const signedPayload = `${timestamp}.${rawBody}`;
  const computed = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const computedBuf = Buffer.from(computed, 'utf8');

  return signatures.some((sig) => {
    const expectedBuf = Buffer.from(sig, 'utf8');
    return computedBuf.length === expectedBuf.length && crypto.timingSafeEqual(computedBuf, expectedBuf);
  });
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
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self)');

    const origin = req.get('origin');
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Figma-Token');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Stripe webhook requires raw Buffer before express.json()
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const signature = req.headers['stripe-signature'];
    const webhookSecret = getStripeWebhookSecret();
    const stripeDiag = inspectStripeSecretKey();

    if (!webhookSecret) {
      res.status(503).json({
        error: 'Stripe webhook signing secret (STRIPE_WEBHOOK_SECRET) is not configured.',
      });
      return;
    }

    if (
      typeof signature !== 'string' ||
      !verifyStripeSignature(rawBody, signature, webhookSecret)
    ) {
      res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      return;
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
        stripeConfigured: stripeDiag.configured,
      });
    } catch {
      res.status(400).json({ error: 'Malformed JSON body.' });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  const aiRateLimiter = createAiRateLimiter(15, 15 * 60 * 1000);
  const verificationEmailRateLimiter = createAiRateLimiter(12, 15 * 60 * 1000);
  const verificationUidCooldown = new Map<string, number>();

  app.get('/api/health', (_req, res) => {
    const stripeDiag = inspectStripeSecretKey();
    const ollamaCfg = getOllamaConfig();
    const activeAiProvider = resolveActiveAiProvider();
    res.json({
      status: 'ok',
      service: 'lynda-plus-api',
      timestamp: new Date().toISOString(),
      env: {
        geminiConfigured: Boolean(getGeminiApiKey()),
        ollamaConfigured: Boolean(ollamaCfg),
        ollamaModel: ollamaCfg?.model ?? null,
        activeAiProvider,
        stripeConfigured: stripeDiag.configured,
        emailDeliveryConfigured: Boolean(getEmailProviderConfig()),
      },
    });
  });

  app.get('/api/billing/status', (_req, res) => {
    const stripeDiag = inspectStripeSecretKey();
    res.json({
      stripeConfigured: stripeDiag.configured,
      stripeStatusReason: stripeDiag.reason,
      stripeMessage: stripeDiag.configured ? '' : stripeDiag.message,
      emailDeliveryConfigured: Boolean(getEmailProviderConfig()),
    });
  });

  app.post('/api/auth/send-verification-email', verificationEmailRateLimiter, async (req, res) => {
    const authHeader = req.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      res.status(401).json({ error: 'Authentication required to send a verification email.' });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.json({
        sent: false,
        fallbackRequired: true,
        reason: 'firebase_not_configured',
      });
      return;
    }

    let decodedToken: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication session.' });
      return;
    }

    const userEmail = typeof decodedToken.email === 'string' ? decodedToken.email.trim() : '';
    if (!userEmail) {
      res.status(400).json({ error: 'Authenticated account has no email address.' });
      return;
    }

    if (decodedToken.email_verified === true) {
      res.json({ sent: false, alreadyVerified: true });
      return;
    }

    const now = Date.now();
    const lastSentAt = verificationUidCooldown.get(decodedToken.uid) || 0;
    const cooldownMs = 45_000;
    if (now - lastSentAt < cooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (now - lastSentAt)) / 1000));
      res.status(429).json({
        error: `Please wait ${retryAfterSec}s before requesting another verification email.`,
      });
      return;
    }

    const emailConfig = getEmailProviderConfig();
    if (!emailConfig) {
      res.json({
        sent: false,
        fallbackRequired: true,
        reason: 'email_provider_not_configured',
      });
      return;
    }

    const appOrigin = resolveSafeAppOrigin(req);
    let generatedLink: string;
    try {
      generatedLink = await adminAuth.generateEmailVerificationLink(userEmail, {
        url: `${appOrigin}/login?verified=1`,
        handleCodeInApp: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isIamError =
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('insufficient-permission') ||
        msg.includes('Could not load the default credentials') ||
        msg.includes('credential');
      if (isIamError) {
        res.json({
          sent: false,
          fallbackRequired: true,
          reason: 'iam_permission_required',
        });
        return;
      }
      res.status(502).json({
        error: 'Failed to generate verification link. Falling back to standard email.',
        fallbackRequired: true,
      });
      return;
    }

    let cleanActionUrl = generatedLink;
    try {
      const parsedLink = new URL(generatedLink);
      const oobCode = parsedLink.searchParams.get('oobCode');
      if (oobCode) {
        cleanActionUrl = `${appOrigin}/auth/action?mode=verifyEmail&oobCode=${encodeURIComponent(oobCode)}`;
      }
    } catch {
      // Keep generatedLink if URL parsing fails
    }

    const displayName =
      typeof decodedToken.name === 'string' && decodedToken.name.trim()
        ? decodedToken.name.trim()
        : userEmail.split('@')[0] || 'there';

    const emailContent = buildVerificationEmailContent({
      displayName,
      email: userEmail,
      actionUrl: cleanActionUrl,
    });

    try {
      if (emailConfig.kind === 'resend') {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${emailConfig.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: emailConfig.from,
            to: [userEmail],
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text,
          }),
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });
        if (!resendRes.ok) {
          throw new Error(`Resend API error (${resendRes.status})`);
        }
      } else {
        const transporter = nodemailer.createTransport({
          host: emailConfig.host,
          port: emailConfig.port,
          secure: emailConfig.secure,
          auth: {
            user: emailConfig.user,
            pass: emailConfig.pass,
          },
        });
        await transporter.sendMail({
          from: emailConfig.from,
          to: userEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
      }

      verificationUidCooldown.set(decodedToken.uid, now);
      if (verificationUidCooldown.size > 2000) {
        for (const [uid, ts] of verificationUidCooldown.entries()) {
          if (now - ts > cooldownMs * 4) {
            verificationUidCooldown.delete(uid);
          }
        }
      }

      res.json({ sent: true, provider: emailConfig.kind });
    } catch (err) {
      const safeErr = err instanceof Error ? err.message : 'Mail transport failed';
      console.error('[lynda-plus] Verification email send error:', safeErr);
      res.status(502).json({
        error:
          'Unable to send the custom verification email right now. Check your SMTP/Resend settings in Settings > Secrets.',
      });
    }
  });

  app.post('/api/bias-audit', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as { questions?: unknown; text?: unknown; method?: unknown };
    const inputQuestions = Array.isArray(body.questions)
      ? body.questions.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      : typeof body.text === 'string' && body.text.trim().length > 0
        ? [body.text.trim()]
        : [];
    const studyMethod = typeof body.method === 'string' ? body.method.trim().slice(0, 60) : '';

    if (inputQuestions.length === 0) {
      res.status(400).json({ error: 'Provide either "questions" (string[]) or "text" (string).' });
      return;
    }

    const activeProvider = resolveActiveAiProvider();
    if (activeProvider === 'none') {
      res.status(503).json({
        error: buildMissingAiProviderError(),
      });
      return;
    }

    const methodRubric =
      studyMethod === 'First-Click Test'
        ? 'Methodology is First-Click Test: Question 1 must state a realistic user goal without naming the exact button/menu label (flag UI-label leakage). Follow-up questions should explore click rationale and expectations.'
        : studyMethod === 'Five-Second Test'
        ? 'Methodology is Five-Second Test: Questions must measure immediate first impressions, visual salience, or unaided recall after a brief timed flash—flag prompts that assume multi-step workflow completion.'
        : studyMethod === 'Moderated Interview'
        ? 'Methodology is Moderated Interview: Anchor questions in concrete recent past behaviour rather than hypothetical future intent, and avoid closed yes/no or double-barrelled prompts.'
        : studyMethod === 'Usability Study'
        ? 'Methodology is Usability Study: Prompts should support realistic think-aloud task exploration without presupposing ease or frustration, and ask one focused thing per question.'
        : '';

    try {
      const prompt = [
        'You are a UX research methodologist writing in British English.',
        'Audit each research question for leading phrasing, confirmation bias, double-barrelled prompts, closed framing, and method fit.',
        methodRubric,
        'Provide a neutrality score (0-100), category, concise explanation, and a neutral rewrite.',
        '',
        ...inputQuestions.slice(0, 50).map((q, i) => `${i + 1}. ${q}`),
      ]
        .filter(Boolean)
        .join('\n');

      if (activeProvider === 'ollama') {
        const { data, provider } = await callOllamaJson<{ findings?: unknown[] } | unknown[]>({
          prompt,
          systemInstruction:
            'You are a UX research methodologist writing in British English. Return strict JSON matching the schema.',
          schema: {
            type: 'object',
            properties: {
              findings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    score: { type: 'integer' },
                    status: { type: 'string', enum: ['neutral', 'warning', 'biased'] },
                    category: { type: 'string' },
                    explanation: { type: 'string' },
                    rewrite: { type: 'string' },
                  },
                  required: ['question', 'score', 'status', 'category', 'explanation', 'rewrite'],
                },
              },
            },
            required: ['findings'],
          },
        });
        const findings = Array.isArray(data)
          ? data
          : Array.isArray(data?.findings)
            ? data.findings
            : [];
        res.json({
          provider,
          auditedCount: inputQuestions.length,
          findings,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: buildMissingAiProviderError() });
        return;
      }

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
      const message = error instanceof Error ? error.message : 'Failed to run bias audit.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/synthesize', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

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

    const activeProvider = resolveActiveAiProvider();
    if (activeProvider === 'none') {
      res.status(503).json({
        error: buildMissingAiProviderError(),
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

    const synthesisPrompt = [
      `You are a senior UX researcher writing in British English for the study "${studyName}".`,
      `Synthesise this transcript from ${participantName} into a brief executive summary, up to 6 key chapters with MM:SS timestamps, thematic counts, and up to 5 concrete UX insights.`,
      'Only cite observations grounded in the transcript.',
      '',
      cleanTranscript,
    ].join('\n');

    try {
      if (activeProvider === 'ollama') {
        const { data: parsed, provider } = await callOllamaJson<AnalyzedPayload>({
          prompt: synthesisPrompt,
          systemInstruction:
            'You are a senior UX researcher writing in British English. Return strict JSON grounded only in the transcript.',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              transcript: { type: 'string' },
              chapters: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    time: { type: 'string' },
                    startSeconds: { type: 'number' },
                    label: { type: 'string' },
                    speaker: { type: 'string' },
                    quote: { type: 'string' },
                  },
                  required: ['time', 'startSeconds', 'label', 'speaker', 'quote'],
                },
              },
              themes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    count: { type: 'integer' },
                    sentiment: { type: 'string', enum: ['Positive', 'Neutral', 'Negative'] },
                  },
                  required: ['name', 'count', 'sentiment'],
                },
              },
              insights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                    severity: { type: 'string', enum: ['Critical', 'Opportunity', 'Positive'] },
                    clipTime: { type: 'string' },
                    mentions: { type: 'integer' },
                  },
                  required: ['title', 'description', 'severity', 'clipTime', 'mentions'],
                },
              },
            },
            required: ['summary', 'chapters', 'themes', 'insights'],
          },
        });

        const sanitized = sanitizeAnalysisResult(
          { ...parsed, transcript: parsed.transcript || cleanTranscript },
          participantName,
          redactionCount
        );
        res.json({
          provider,
          projectId: body.projectId ?? null,
          ...sanitized,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: buildMissingAiProviderError() });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: synthesisPrompt,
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

  app.post('/api/sessions/analyze-media', aiRateLimiter, async (req, res, next) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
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
        error: getOllamaConfig()
          ? 'Audio/video file transcription requires GEMINI_API_KEY because local Ollama models do not natively ingest raw audio/video files. Set GEMINI_API_KEY as a media fallback, or use text transcript synthesis on Ollama.'
          : buildMissingGeminiKeyError(),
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

  // Figma Prototype & Frame Importer Proxy (strictly figma.com HTTPS + authenticated user)
  app.post('/api/figma/import', aiRateLimiter, async (req: Request, res: Response) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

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

  app.post('/api/sessions/suggest-followup', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as {
      studyName?: unknown;
      studyObjective?: unknown;
      transcript?: unknown;
      questions?: unknown;
    };

    const rawTranscript =
      typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 6000) : '';
    const studyObjective =
      typeof body.studyObjective === 'string' ? body.studyObjective.trim().slice(0, 600) : '';
    const studyName =
      typeof body.studyName === 'string' && body.studyName.trim()
        ? body.studyName.trim().slice(0, 160)
        : 'UX Research Interview';
    const guideQuestions = Array.isArray(body.questions)
      ? body.questions
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .slice(0, 20)
          .map((q) => scrubPiiText(q.trim().slice(0, 300)).scrubbed)
      : [];

    if (!rawTranscript && !studyObjective) {
      res.status(400).json({ error: 'Provide either "transcript" or "studyObjective".' });
      return;
    }

    const activeProvider = resolveActiveAiProvider();
    if (activeProvider === 'none') {
      res.status(503).json({
        error: buildMissingAiProviderError(),
      });
      return;
    }

    try {
      const { scrubbed: cleanTranscript } = scrubPiiText(rawTranscript);
      const { scrubbed: cleanObjective } = scrubPiiText(studyObjective);

      const prompt = [
        'You are an expert UX research moderator writing in British English.',
        'Given the study context, discussion guide, and recent interview transcript, suggest ONE non-leading, open-ended follow-up probe.',
        'Avoid confirmation bias, positive/negative priming adjectives, hypothetical future guesses, and repeating questions already asked verbatim.',
        '',
        `Study: ${studyName}`,
        cleanObjective ? `Objective: ${cleanObjective}` : '',
        guideQuestions.length > 0
          ? `Discussion Guide:\n${guideQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
          : '',
        cleanTranscript ? `Recent transcript:\n${cleanTranscript}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      let parsed: { suggestion?: string; rationale?: string; score?: number };
      let providerLabel = 'gemini-4-hydrogen';

      if (activeProvider === 'ollama') {
        const ollamaOut = await callOllamaJson<{
          suggestion?: string;
          rationale?: string;
          score?: number;
        }>({
          prompt,
          systemInstruction:
            'You are an expert UX research moderator writing in British English. Return strict JSON with suggestion, rationale, and score (0-100).',
          schema: {
            type: 'object',
            properties: {
              suggestion: { type: 'string' },
              rationale: { type: 'string' },
              score: { type: 'integer' },
            },
            required: ['suggestion', 'rationale', 'score'],
          },
        });
        parsed = ollamaOut.data;
        providerLabel = ollamaOut.provider;
      } else {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: buildMissingAiProviderError() });
          return;
        }
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestion: { type: Type.STRING },
                rationale: { type: Type.STRING },
                score: { type: Type.INTEGER },
              },
            },
          },
        });
        parsed = JSON.parse((response.text ?? '{}').trim()) as {
          suggestion?: string;
          rationale?: string;
          score?: number;
        };
      }

      const suggestion =
        typeof parsed.suggestion === 'string' && parsed.suggestion.trim()
          ? parsed.suggestion.trim().slice(0, 400)
          : 'Walk me through what you expected to happen at that step.';
      const rationale =
        typeof parsed.rationale === 'string' && parsed.rationale.trim()
          ? parsed.rationale.trim().slice(0, 300)
          : 'Open-ended behavioural prompt anchored in the participant’s immediate actions.';
      const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 96)));

      res.json({
        provider: providerLabel,
        suggestion,
        rationale,
        score,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to generate neutral follow-up.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/integrations/linear', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as {
      action?: unknown;
      apiKey?: unknown;
      teamId?: unknown;
      title?: unknown;
      description?: unknown;
    };

    const action = body.action === 'create' ? 'create' : body.action === 'test' ? 'test' : null;
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

    if (!action) {
      res.status(400).json({ error: 'Field "action" must be either "test" or "create".' });
      return;
    }

    if (!apiKey || apiKey.length > 512) {
      res.status(400).json({ error: 'A valid Linear API key is required.' });
      return;
    }

    try {
      if (action === 'test') {
        const query = `
          query ViewerTest {
            viewer {
              name
              email
            }
            teams {
              nodes {
                id
                name
                key
              }
            }
          }
        `;

        const linearRes = await fetch('https://api.linear.app/graphql', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: apiKey,
          },
          body: JSON.stringify({ query }),
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });

        if (!linearRes.ok) {
          res.status(linearRes.status === 401 ? 401 : 502).json({
            error: `Linear rejected the API key (${linearRes.status}).`,
          });
          return;
        }

        const json = (await linearRes.json()) as {
          data?: {
            viewer?: { name?: string; email?: string };
            teams?: { nodes?: Array<{ id: string; name: string; key: string }> };
          };
          errors?: Array<{ message: string }>;
        };

        if (json.errors?.length) {
          res.status(400).json({ error: json.errors[0].message || 'Linear connection test failed.' });
          return;
        }

        const teams = (json.data?.teams?.nodes || []).slice(0, 12);
        const viewerName = json.data?.viewer?.name || 'Linear user';
        res.json({
          ok: true,
          viewerName,
          teams,
          message: `Connected to Linear as ${viewerName} (${teams.length} team${teams.length === 1 ? '' : 's'} accessible).`,
        });
        return;
      }

      const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 240) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : '';

      if (!teamId || !title) {
        res.status(400).json({ error: 'Fields "teamId" and "title" are required to create a Linear issue.' });
        return;
      }

      const mutation = `
        mutation IssueCreate($input: IssueCreateInput!) {
          issueCreate(input: $input) {
            success
            issue {
              identifier
              url
            }
          }
        }
      `;

      const linearRes = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: apiKey,
        },
        body: JSON.stringify({
          query: mutation,
          variables: {
            input: {
              teamId,
              title,
              description,
            },
          },
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      if (!linearRes.ok) {
        res.status(linearRes.status === 401 ? 401 : 502).json({
          error: `Linear API error (${linearRes.status}).`,
        });
        return;
      }

      const json = (await linearRes.json()) as {
        data?: { issueCreate?: { success?: boolean; issue?: { identifier?: string; url?: string } } };
        errors?: Array<{ message: string }>;
      };

      if (json.errors?.length) {
        res.status(400).json({ error: json.errors[0].message || 'Failed to create Linear issue.' });
        return;
      }

      const issue = json.data?.issueCreate?.issue;
      res.json({
        ok: Boolean(json.data?.issueCreate?.success),
        issueKey: issue?.identifier,
        issueUrl:
          typeof issue?.url === 'string' && issue.url.startsWith('https://linear.app/')
            ? issue.url
            : undefined,
        message: issue?.identifier
          ? `Created Linear issue ${issue.identifier}`
          : 'Created Linear issue',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Linear API at this time.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/integrations/jira', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as {
      action?: unknown;
      jiraBaseUrl?: unknown;
      jiraEmail?: unknown;
      jiraApiToken?: unknown;
      jiraProjectKey?: unknown;
      summary?: unknown;
      description?: unknown;
    };

    const action = body.action === 'create' ? 'create' : body.action === 'test' ? 'test' : null;
    if (!action) {
      res.status(400).json({ error: 'Field "action" must be either "test" or "create".' });
      return;
    }

    const rawBaseUrl = typeof body.jiraBaseUrl === 'string' ? body.jiraBaseUrl.trim() : '';
    const jiraEmail = typeof body.jiraEmail === 'string' ? body.jiraEmail.trim() : '';
    const jiraApiToken = typeof body.jiraApiToken === 'string' ? body.jiraApiToken.trim() : '';

    if (!rawBaseUrl || !jiraEmail || !jiraApiToken) {
      res.status(400).json({
        error: 'Jira Site URL, Account Email, and API Token are required.',
      });
      return;
    }

    let siteOrigin: string;
    try {
      const parsed = new URL(rawBaseUrl);
      const host = parsed.hostname.toLowerCase();
      const allowedHost =
        (host.endsWith('.atlassian.net') && host.length > '.atlassian.net'.length) ||
        (host.endsWith('.jira.com') && host.length > '.jira.com'.length);
      if (
        parsed.protocol !== 'https:' ||
        !allowedHost ||
        parsed.username ||
        parsed.password ||
        parsed.port ||
        parsed.search ||
        parsed.hash
      ) {
        res.status(400).json({
          error: 'Jira Site URL must be an HTTPS Atlassian Cloud URL (e.g. https://your-org.atlassian.net).',
        });
        return;
      }
      siteOrigin = `${parsed.protocol}//${parsed.hostname}`;
    } catch {
      res.status(400).json({ error: 'Invalid Jira Site URL.' });
      return;
    }

    const basicAuth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');

    try {
      if (action === 'test') {
        const myselfRes = await fetch(`${siteOrigin}/rest/api/3/myself`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Basic ${basicAuth}`,
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });

        if (!myselfRes.ok) {
          res.status(myselfRes.status === 401 ? 401 : 502).json({
            error: `Jira authentication failed (${myselfRes.status}). Check your Site URL, email, and API token.`,
          });
          return;
        }

        const profile = (await myselfRes.json()) as { displayName?: string; emailAddress?: string };
        const name = profile.displayName || profile.emailAddress || jiraEmail;
        res.json({
          ok: true,
          displayName: name,
          message: `Connected to Jira Cloud as ${name}.`,
        });
        return;
      }

      const jiraProjectKey =
        typeof body.jiraProjectKey === 'string' ? body.jiraProjectKey.trim().slice(0, 32) : '';
      const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 240) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : '';

      if (!jiraProjectKey || !summary) {
        res.status(400).json({
          error: 'Fields "jiraProjectKey" and "summary" are required to create a Jira issue.',
        });
        return;
      }

      const jiraRes = await fetch(`${siteOrigin}/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Basic ${basicAuth}`,
        },
        body: JSON.stringify({
          fields: {
            project: { key: jiraProjectKey },
            summary,
            issuetype: { name: 'Task' },
            description: {
              type: 'doc',
              version: 1,
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: description || summary }],
                },
              ],
            },
          },
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      if (!jiraRes.ok) {
        const errPayload = (await jiraRes.json().catch(() => ({}))) as {
          errorMessages?: string[];
        };
        const detail = errPayload.errorMessages?.[0] || `Jira API error (${jiraRes.status}).`;
        res.status(jiraRes.status === 401 ? 401 : 502).json({ error: detail });
        return;
      }

      const json = (await jiraRes.json()) as { key?: string };
      res.json({
        ok: true,
        issueKey: json.key,
        issueUrl: json.key ? `${siteOrigin}/browse/${encodeURIComponent(json.key)}` : undefined,
        message: json.key ? `Created Jira issue ${json.key}` : 'Created Jira issue',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Jira Cloud at this time.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/integrations/slack', aiRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as {
      action?: unknown;
      webhookUrl?: unknown;
      title?: unknown;
      description?: unknown;
      severity?: unknown;
      studyName?: unknown;
      clipUrl?: unknown;
    };

    const action = body.action === 'notify' ? 'notify' : body.action === 'test' ? 'test' : null;
    if (!action) {
      res.status(400).json({ error: 'Field "action" must be either "test" or "notify".' });
      return;
    }

    const rawWebhook = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
    let validatedWebhookUrl: string;
    try {
      const parsed = new URL(rawWebhook);
      if (
        parsed.protocol !== 'https:' ||
        parsed.hostname.toLowerCase() !== 'hooks.slack.com' ||
        !parsed.pathname.startsWith('/services/') ||
        parsed.username ||
        parsed.password ||
        parsed.port ||
        parsed.search ||
        parsed.hash
      ) {
        res.status(400).json({
          error: 'Slack webhook URL must start with https://hooks.slack.com/services/...',
        });
        return;
      }
      validatedWebhookUrl = parsed.toString();
    } catch {
      res.status(400).json({ error: 'Enter a valid Slack incoming webhook URL.' });
      return;
    }

    try {
      const text =
        action === 'test'
          ? 'LyndaPlus connected: Research alerts and verified UX insights are ready to post to this channel.'
          : [
              `*${typeof body.severity === 'string' ? `[${body.severity.slice(0, 24)}] ` : ''}${
                typeof body.title === 'string' && body.title.trim()
                  ? body.title.trim().slice(0, 200)
                  : 'New UX Research Insight'
              }*`,
              typeof body.studyName === 'string' && body.studyName.trim()
                ? `_Study: ${body.studyName.trim().slice(0, 140)}_`
                : '',
              typeof body.description === 'string' && body.description.trim()
                ? scrubPiiText(body.description.trim().slice(0, 1200)).scrubbed
                : '',
              typeof body.clipUrl === 'string' && body.clipUrl.startsWith('https://')
                ? `Evidence Clip: ${body.clipUrl.slice(0, 500)}`
                : '',
            ]
              .filter(Boolean)
              .join('\n');

      const slackRes = await fetch(validatedWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      if (!slackRes.ok) {
        res.status(502).json({
          error: `Slack webhook returned HTTP ${slackRes.status}. Verify the channel webhook is active.`,
        });
        return;
      }

      res.json({
        ok: true,
        message:
          action === 'test'
            ? 'Verified Slack webhook and posted a test message to your channel.'
            : 'Posted research insight to Slack.',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Slack webhook at this time.';
      res.status(502).json({ error: message });
    }
  });

  const STRIPE_PACK_CATALOG: Record<
    string,
    { label: string; hours: number; amountPence: number }
  > = {
    quick: { label: 'Single Study Pack (+5 hrs)', hours: 5, amountPence: 1900 },
    team: { label: 'Sprint Research Pack (+20 hrs)', hours: 20, amountPence: 6900 },
    scale: { label: 'Quarterly Scale Pack (+100 hrs)', hours: 100, amountPence: 29900 },
  };

  function resolveSafeBillingOrigin(req: Request): string {
    return resolveSafeAppOrigin(req);
  }

  const billingRateLimiter = createAiRateLimiter(30, 15 * 60 * 1000);

  app.post('/api/stripe/checkout', billingRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const caller = authResult.decoded;

    const body = (req.body || {}) as { packId?: unknown; userEmail?: unknown };
    const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
    const pack = STRIPE_PACK_CATALOG[packId];

    if (!pack) {
      res.status(400).json({ error: 'Unknown credit pack selected.' });
      return;
    }

    const stripeDiag = inspectStripeSecretKey();
    if (!stripeDiag.configured) {
      res.status(503).json({
        error: stripeDiag.message,
        reason: stripeDiag.reason,
      });
      return;
    }

    const origin = resolveSafeBillingOrigin(req);
    const params = new URLSearchParams({
      mode: 'payment',
      success_url: `${origin}/dashboard/settings/team?billing=success&pack=${encodeURIComponent(packId)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/settings/team?billing=cancelled`,
      'line_items[0][price_data][currency]': 'gbp',
      'line_items[0][price_data][unit_amount]': String(pack.amountPence),
      'line_items[0][price_data][product_data][name]': `LyndaPlus ${pack.label}`,
      'line_items[0][quantity]': '1',
      'metadata[packId]': packId,
      'metadata[synthesisHours]': String(pack.hours),
      'metadata[uid]': caller.uid,
    });

    const callerEmail =
      typeof caller.email === 'string' && caller.email.includes('@')
        ? caller.email.trim().slice(0, 160)
        : '';
    if (callerEmail) {
      params.set('customer_email', callerEmail);
    }

    try {
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeDiag.key}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      const json = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };

      if (!stripeRes.ok || !json.url) {
        res.status(502).json({
          error: json.error?.message || `Stripe Checkout failed (${stripeRes.status}).`,
        });
        return;
      }

      res.json({
        sessionId: json.id,
        url: json.url,
        hours: pack.hours,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Stripe Checkout at this time.';
      res.status(502).json({ error: message });
    }
  });

  const STRIPE_SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9_]{8,120}$/;
  const claimedStripeSessions = new Set<string>();

  app.post('/api/stripe/verify-session', billingRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const caller = authResult.decoded;

    const body = (req.body || {}) as { sessionId?: unknown };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

    if (!STRIPE_SESSION_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Stripe Checkout session identifier.' });
      return;
    }

    const stripeDiag = inspectStripeSecretKey();
    if (!stripeDiag.configured) {
      res.status(503).json({
        error: stripeDiag.message,
        reason: stripeDiag.reason,
      });
      return;
    }

    try {
      const stripeRes = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${stripeDiag.key}`,
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        }
      );

      const session = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        status?: string;
        payment_status?: string;
        amount_total?: number;
        metadata?: { packId?: string; synthesisHours?: string; uid?: string };
        error?: { message?: string };
      };

      if (!stripeRes.ok || !session.id) {
        res.status(502).json({
          error: session.error?.message || `Unable to verify Stripe Checkout session (${stripeRes.status}).`,
        });
        return;
      }

      if (session.payment_status !== 'paid' || session.status !== 'complete') {
        res.status(402).json({
          verified: false,
          error: 'Checkout session has not been paid yet.',
        });
        return;
      }

      const sessionOwnerUid = typeof session.metadata?.uid === 'string' ? session.metadata.uid.trim() : '';
      if (sessionOwnerUid && sessionOwnerUid !== caller.uid) {
        const callerIsAdmin = await isCallerAdminServerSide(caller);
        if (!callerIsAdmin) {
          res.status(403).json({
            verified: false,
            error: 'This checkout session belongs to a different workspace account.',
          });
          return;
        }
      }

      const packId = typeof session.metadata?.packId === 'string' ? session.metadata.packId : '';
      const pack = STRIPE_PACK_CATALOG[packId];
      if (!pack) {
        res.status(400).json({
          verified: false,
          error: 'Checkout session does not correspond to a recognised synthesis credit pack.',
        });
        return;
      }

      let alreadyClaimed = claimedStripeSessions.has(session.id);
      const serverCreditResult = await creditSynthesisHoursServerSide({
        uid: sessionOwnerUid || caller.uid,
        email: typeof caller.email === 'string' ? caller.email : '',
        displayName: typeof caller.name === 'string' ? caller.name : '',
        hours: pack.hours,
        amountGbp:
          typeof session.amount_total === 'number'
            ? session.amount_total / 100
            : pack.amountPence / 100,
        packName: pack.label,
        kind: 'Credit Pack',
        reference: session.id,
        dedupeRecordId: session.id,
      }).catch(() => ({ serverCredited: false, alreadyRecorded: false }));

      if (serverCreditResult.alreadyRecorded) {
        alreadyClaimed = true;
      }

      if (!alreadyClaimed) {
        if (claimedStripeSessions.size >= 2000) {
          const oldest = claimedStripeSessions.values().next().value;
          if (oldest) claimedStripeSessions.delete(oldest);
        }
        claimedStripeSessions.add(session.id);
      }

      res.json({
        verified: true,
        alreadyClaimed,
        serverCredited: serverCreditResult.serverCredited,
        sessionId: session.id,
        packId,
        packLabel: pack.label,
        hours: pack.hours,
        amountTotal: typeof session.amount_total === 'number' ? session.amount_total : pack.amountPence,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Stripe to verify checkout session.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/stripe/portal', billingRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const caller = authResult.decoded;

    const email =
      typeof caller.email === 'string' && caller.email.includes('@')
        ? caller.email.trim().slice(0, 160)
        : '';

    if (!email) {
      res.status(400).json({ error: 'A verified account email address is required to open the billing portal.' });
      return;
    }

    const stripeDiag = inspectStripeSecretKey();
    if (!stripeDiag.configured) {
      res.status(503).json({
        error: stripeDiag.message,
        reason: stripeDiag.reason,
      });
      return;
    }

    try {
      const searchRes = await fetch(
        `https://api.stripe.com/v1/customers?email=${encodeURIComponent(email)}&limit=1`,
        {
          headers: { Authorization: `Bearer ${stripeDiag.key}` },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        }
      );
      const searchJson = (await searchRes.json().catch(() => ({}))) as {
        data?: Array<{ id: string }>;
        error?: { message?: string };
      };

      if (!searchRes.ok) {
        res.status(502).json({
          error: searchJson.error?.message || 'Unable to look up Stripe customer.',
        });
        return;
      }

      const customerId = searchJson.data?.[0]?.id;
      if (!customerId) {
        res.status(404).json({
          error: 'No Stripe billing profile found for this email yet. Complete a credit pack purchase first.',
        });
        return;
      }

      const origin = resolveSafeBillingOrigin(req);
      const portalParams = new URLSearchParams({
        customer: customerId,
        return_url: `${origin}/dashboard/settings/team`,
      });

      const portalRes = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeDiag.key}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: portalParams.toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      const portalJson = (await portalRes.json().catch(() => ({}))) as {
        url?: string;
        error?: { message?: string };
      };

      if (!portalRes.ok || !portalJson.url) {
        res.status(502).json({
          error: portalJson.error?.message || `Stripe Billing Portal failed (${portalRes.status}).`,
        });
        return;
      }

      res.json({ url: portalJson.url });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Stripe Billing Portal at this time.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/billing/redeem-voucher', billingRateLimiter, async (req, res) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const caller = authResult.decoded;

    const body = (req.body || {}) as { code?: unknown };
    const code = typeof body.code === 'string'
      ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40)
      : '';
    if (code.length < 3) {
      res.status(400).json({ error: 'Enter a valid voucher code.' });
      return;
    }

    const adminDb = getFirebaseAdminDb();
    if (!adminDb) {
      res.json({ serverHandled: false, fallbackClient: true });
      return;
    }

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const voucherRef = adminDb.collection('vouchers').doc(code);
        const voucherSnap = await tx.get(voucherRef);
        if (!voucherSnap.exists) {
          throw new Error('VOUCHER_NOT_FOUND');
        }
        const data = voucherSnap.data() || {};
        if (!data.active) {
          throw new Error('VOUCHER_INACTIVE');
        }
        const expiresAt = String(data.expiresAt || '').trim();
        if (expiresAt) {
          const expiryDate = new Date(`${expiresAt}T23:59:59Z`);
          if (!Number.isNaN(expiryDate.getTime()) && expiryDate.getTime() < Date.now()) {
            throw new Error('VOUCHER_EXPIRED');
          }
        }
        const used = Number(data.redemptionsUsed ?? 0);
        const max = Number(data.maxRedemptions ?? 0);
        if (used >= max) {
          throw new Error('VOUCHER_EXHAUSTED');
        }

        const rewardType =
          data.rewardType === 'PercentOff' || data.rewardType === 'PlanUpgrade'
            ? data.rewardType
            : 'Hours';
        const rewardValue = Math.max(0, Number(data.rewardValue ?? 0));
        const cleanEmail =
          typeof caller.email === 'string' && caller.email.trim()
            ? caller.email.trim().slice(0, 160)
            : 'workspace@lyndaplus.app';
        const cleanName =
          typeof caller.name === 'string' && caller.name.trim()
            ? caller.name.trim().slice(0, 120)
            : cleanEmail.split('@')[0] || 'Workspace Member';

        let serverCredited = false;
        if (rewardType === 'Hours' && rewardValue > 0) {
          const isRoot = cleanEmail.toLowerCase() === ROOT_ADMIN_EMAIL;
          const adminSnap = isRoot ? null : await tx.get(adminDb.collection('admins').doc(caller.uid));
          const callerIsAdmin = isRoot || (Boolean(adminSnap?.exists) && adminSnap?.data()?.role === 'Admin');

          if (callerIsAdmin) {
            const settingsRef = adminDb.collection('workspaceSettings').doc('global');
            const settingsSnap = await tx.get(settingsRef);
            const currentPool = Number(settingsSnap.data()?.synthesisHoursPool ?? 12.4);
            const nextPool = Math.min(1000000, Number((currentPool + rewardValue).toFixed(1)));
            if (settingsSnap.exists) {
              tx.update(settingsRef, {
                synthesisHoursPool: nextPool,
                updatedBy: cleanEmail,
                updatedAt: FieldValue.serverTimestamp(),
              });
            } else {
              tx.set(settingsRef, {
                samlSsoEnforced: true,
                privacyShieldDefault: true,
                dataResidency: 'EU-West (London)',
                britishSpellingDefault: true,
                autoCorrectEnabledDefault: true,
                synthesisHoursPool: nextPool,
                updatedBy: cleanEmail,
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          } else {
            const userRef = adminDb.collection('userAccounts').doc(caller.uid);
            const userSnap = await tx.get(userRef);
            if (userSnap.exists) {
              const currentQuota = Number(userSnap.data()?.hoursQuota ?? 0);
              const nextQuota = Math.min(1000000, Number((currentQuota + rewardValue).toFixed(1)));
              tx.update(userRef, {
                hoursQuota: nextQuota,
                updatedAt: FieldValue.serverTimestamp(),
              });
            } else {
              tx.set(userRef, {
                uid: caller.uid,
                email: cleanEmail,
                displayName: cleanName,
                role: 'Editor',
                status: 'Active',
                plan: 'Free',
                workgroupId: '',
                provider: 'firebase',
                emailVerified: true,
                hoursQuota: Math.min(1000000, Number((15 + rewardValue).toFixed(1))),
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }
          serverCredited = true;
        }

        const ledgerLabel =
          rewardType === 'Hours'
            ? `Voucher ${code} (+${rewardValue}h)`
            : rewardType === 'PercentOff'
            ? `Voucher ${code} (${rewardValue}% off)`
            : `Voucher ${code} (${rewardValue}-day upgrade)`;

        const billRef = adminDb
          .collection('billingRecords')
          .doc(`vch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
        tx.set(billRef, {
          customerEmail: cleanEmail,
          workgroupName: '',
          packName: ledgerLabel.slice(0, 120),
          kind: 'Voucher Redemption',
          amountGbp: 0,
          hoursGranted: rewardType === 'Hours' ? rewardValue : 0,
          status: 'Comp',
          reference: code,
          createdBy: cleanEmail,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.update(voucherRef, {
          redemptionsUsed: used + 1,
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          serverHandled: true,
          serverCredited,
          code,
          rewardType,
          rewardValue,
          description: String(data.description || ''),
        };
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'VOUCHER_NOT_FOUND') {
        res.status(404).json({ error: 'Voucher code not found. Check the spelling and try again.' });
        return;
      }
      if (msg === 'VOUCHER_INACTIVE') {
        res.status(400).json({ error: 'This voucher code is currently paused or inactive.' });
        return;
      }
      if (msg === 'VOUCHER_EXPIRED') {
        res.status(400).json({ error: 'This voucher code has expired.' });
        return;
      }
      if (msg === 'VOUCHER_EXHAUSTED') {
        res.status(400).json({ error: 'This voucher code has reached its redemption limit.' });
        return;
      }
      if (isAdminIamError(err)) {
        res.json({ serverHandled: false, fallbackClient: true });
        return;
      }
      res.status(502).json({ error: 'Unable to redeem voucher code.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Synthetic Pre-Test / AI Dry-Run Personas (strictly segregated from humans)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/synthetic-dry-run', aiRateLimiter, async (req: Request, res: Response) => {
    const authResult = await verifySignedInCaller(req);
    if ('status' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const body = (req.body || {}) as {
      studyName?: unknown;
      method?: unknown;
      objective?: unknown;
      primaryQuestion?: unknown;
      questions?: unknown;
      privacyShieldEnabled?: unknown;
      stimulusImageDataUrl?: unknown;
      personas?: unknown;
    };

    const studyName =
      typeof body.studyName === 'string' && body.studyName.trim()
        ? body.studyName.trim().slice(0, 160)
        : '';
    const method =
      typeof body.method === 'string' && body.method.trim()
        ? body.method.trim().slice(0, 60)
        : 'Usability Study';
    const objective =
      typeof body.objective === 'string' ? body.objective.trim().slice(0, 1000) : '';
    const primaryQuestion =
      typeof body.primaryQuestion === 'string' ? body.primaryQuestion.trim().slice(0, 1000) : '';
    const questionnaireQuestions = Array.isArray(body.questions)
      ? body.questions
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .map((q) => q.trim().slice(0, 1000))
          .slice(0, 50)
      : [];
    const privacyShieldEnabled = Boolean(body.privacyShieldEnabled);
    const rawStimulusImage =
      typeof body.stimulusImageDataUrl === 'string' ? body.stimulusImageDataUrl.trim() : '';
    const stimulusImageMatch =
      rawStimulusImage.length > 0 && rawStimulusImage.length <= 350_000
        ? rawStimulusImage.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/)
        : null;
    const stimulusImagePart = stimulusImageMatch
      ? {
          mimeType: stimulusImageMatch[1],
          data: stimulusImageMatch[2],
        }
      : null;

    if (!studyName || (!objective && !primaryQuestion)) {
      res.status(400).json({
        error: 'Provide a study name and at least a study objective or primary research question.',
      });
      return;
    }

    interface IncomingPersona {
      id?: unknown;
      name?: unknown;
      role?: unknown;
      age?: unknown;
      techComfort?: unknown;
      skepticism?: unknown;
      domainContext?: unknown;
      goals?: unknown;
      painPoints?: unknown;
      accessibilityNeeds?: unknown;
      customInstructions?: unknown;
    }

    const rawPersonas = Array.isArray(body.personas) ? (body.personas as IncomingPersona[]) : [];
    const personas = rawPersonas
      .slice(0, 4)
      .map((p, idx) => ({
        id:
          typeof p?.id === 'string' && p.id.trim()
            ? p.id.trim().slice(0, 64)
            : `persona_${idx + 1}`,
        name:
          typeof p?.name === 'string' && p.name.trim()
            ? p.name.trim().slice(0, 80)
            : `AI Persona ${idx + 1}`,
        role:
          typeof p?.role === 'string' && p.role.trim()
            ? p.role.trim().slice(0, 120)
            : 'Research Participant',
        age: Math.min(100, Math.max(18, Math.round(Number(p?.age) || 35))),
        techComfort:
          p?.techComfort === 'Low' || p?.techComfort === 'High' ? p.techComfort : 'Moderate',
        skepticism:
          p?.skepticism === 'Low' || p?.skepticism === 'High' ? p.skepticism : 'Medium',
        domainContext:
          typeof p?.domainContext === 'string' ? p.domainContext.trim().slice(0, 240) : '',
        goals: typeof p?.goals === 'string' ? p.goals.trim().slice(0, 320) : '',
        painPoints: typeof p?.painPoints === 'string' ? p.painPoints.trim().slice(0, 320) : '',
        accessibilityNeeds:
          typeof p?.accessibilityNeeds === 'string'
            ? p.accessibilityNeeds.trim().slice(0, 240)
            : '',
        customInstructions:
          typeof p?.customInstructions === 'string'
            ? p.customInstructions.trim().slice(0, 400)
            : '',
      }))
      .filter((p) => p.name.length > 0);

    if (personas.length === 0) {
      res.status(400).json({ error: 'Select between 1 and 4 AI personas for a synthetic dry-run.' });
      return;
    }

    const activeProvider = resolveActiveAiProvider();
    if (activeProvider === 'none') {
      res.status(503).json({
        error: buildMissingAiProviderError(),
      });
      return;
    }

    const personaBriefs = personas
      .map(
        (p, idx) =>
          [
            `Persona ${idx + 1}: ${p.name} (ID: ${p.id})`,
            `- Role/Archetype: ${p.role}, Age ${p.age}`,
            `- Tech Comfort: ${p.techComfort} · Scepticism: ${p.skepticism}`,
            p.domainContext ? `- Domain Context: ${p.domainContext}` : '',
            p.goals ? `- Primary Goal: ${p.goals}` : '',
            p.painPoints ? `- Known Frustrations: ${p.painPoints}` : '',
            p.accessibilityNeeds ? `- Accessibility / Constraints: ${p.accessibilityNeeds}` : '',
            p.customInstructions ? `- Custom Behaviour Rules: ${p.customInstructions}` : '',
          ]
            .filter(Boolean)
            .join('\n')
      )
      .join('\n\n');

    const methodGuidance =
      method === 'Five-Second Test'
        ? 'Method Rules (Five-Second Test): Simulate a brief 5-second visual glance followed by unaided memory recall with the screen hidden. Flag if there are too many recall questions (>4 causes memory decay) or if prompts assume deep workflow exploration.'
        : method === 'First-Click Test'
        ? 'Method Rules (First-Click Test): Simulate where each persona clicks first to accomplish Q1 and how long they hesitate. Flag if Q1 leaks exact button labels (turning it into word search) or if competing visual targets split attention.'
        : method === 'Moderated Interview'
        ? 'Method Rules (Moderated Interview): Evaluate script pacing, open-ended behavioural grounding, and whether questions invite rich stories versus one-word answers or hypothetical guesses.'
        : 'Method Rules (Usability Study): Simulate each persona navigating the screen/prototype openly across every question in order, flagging ambiguous tasks, cognitive fatigue, missing affordances, and likely Single Ease Question (SEQ) drop-offs.';

    const prompt = [
      'You are simulating a pre-launch Synthetic Dry-Run UX study in British English for LyndaPlus.',
      'Your job is to stress-test the research script and product flow BEFORE real human participants are recruited.',
      'Be constructively critical and realistic — avoid sycophantic praise. Stay faithful to each persona’s tech comfort, scepticism, accessibility needs, and constraints.',
      'Explicitly surface ambiguous question wording, compliance/trust anxieties, missing fallbacks, and likely drop-off triggers.',
      methodGuidance,
      stimulusImagePart
        ? 'An uploaded visual stimulus screenshot of the interface is attached — inspect its visual hierarchy, labels, contrast, and layout directly when predicting persona reactions.'
        : '',
      '',
      `Study Title: ${studyName}`,
      `Methodology: ${method}`,
      `Privacy Shield Enforced: ${privacyShieldEnabled ? 'Yes (browser-level PII masking active)' : 'No'}`,
      objective ? `Study Objective: ${objective}` : '',
      questionnaireQuestions.length > 1
        ? [
            `Full Questionnaire (${questionnaireQuestions.length} questions):`,
            ...questionnaireQuestions.map((q, i) => `Q${i + 1}. ${q}`),
          ].join('\n')
        : primaryQuestion
        ? `Primary Research Question / Prompt: ${primaryQuestion}`
        : '',
      '',
      'Selected AI Personas (simulate each one distinctly):',
      personaBriefs,
      '',
      'Return structured JSON matching the schema:',
      '- overallReadinessScore (0-100): how ready the script & flow are for human recruitment.',
      '- executiveSummary: 2-3 concise sentences summarising predicted human drop-offs and script improvements.',
      '- scriptWarnings: 1-5 specific flaws, ambiguities, or hidden assumptions in the study prompt/objective.',
      '- personaReactions: exactly one entry per selected persona using their exact personaId, personaName, and personaRole.',
      '- predictedFrictions: 2-5 prioritised UX/script hypotheses (Critical, Opportunity, or Positive) clearly framed as pre-test predictions.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      interface RawSyntheticPayload {
        overallReadinessScore?: number;
        executiveSummary?: string;
        scriptWarnings?: string[];
        personaReactions?: Array<{
          personaId?: string;
          personaName?: string;
          personaRole?: string;
          predictedOutcome?: string;
          confidenceScore?: number;
          simulatedResponse?: string;
          hesitationTrigger?: string;
          accessibilityOrTrustNote?: string;
        }>;
        predictedFrictions?: Array<{
          title?: string;
          description?: string;
          severity?: string;
          affectedPersonas?: string[];
        }>;
      }

      const syntheticJsonSchema = {
        type: 'object',
        properties: {
          overallReadinessScore: { type: 'integer' },
          executiveSummary: { type: 'string' },
          scriptWarnings: {
            type: 'array',
            items: { type: 'string' },
          },
          personaReactions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                personaId: { type: 'string' },
                personaName: { type: 'string' },
                personaRole: { type: 'string' },
                predictedOutcome: {
                  type: 'string',
                  enum: ['Completed Smoothly', 'Completed with Friction', 'Likely Drop-Off'],
                },
                confidenceScore: { type: 'integer' },
                simulatedResponse: { type: 'string' },
                hesitationTrigger: { type: 'string' },
                accessibilityOrTrustNote: { type: 'string' },
              },
              required: [
                'personaId',
                'personaName',
                'personaRole',
                'predictedOutcome',
                'confidenceScore',
                'simulatedResponse',
                'hesitationTrigger',
                'accessibilityOrTrustNote',
              ],
            },
          },
          predictedFrictions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                severity: {
                  type: 'string',
                  enum: ['Critical', 'Opportunity', 'Positive'],
                },
                affectedPersonas: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['title', 'description', 'severity', 'affectedPersonas'],
            },
          },
        },
        required: [
          'overallReadinessScore',
          'executiveSummary',
          'scriptWarnings',
          'personaReactions',
          'predictedFrictions',
        ],
      };

      const syntheticSystemInstruction =
        'You are a rigorous UX research methodologist and synthetic pre-test simulator writing in British English. Never invent real human metrics; frame all findings honestly as pre-launch synthetic predictions to guide human study prep.';

      let parsed: RawSyntheticPayload;
      let providerLabel = 'gemini-4-hydrogen';

      if (activeProvider === 'ollama') {
        const ollamaOut = await callOllamaJson<RawSyntheticPayload>({
          prompt,
          systemInstruction: syntheticSystemInstruction,
          schema: syntheticJsonSchema,
          imagesBase64: stimulusImagePart ? [stimulusImagePart.data] : undefined,
        });
        parsed = ollamaOut.data;
        providerLabel = ollamaOut.provider;
      } else {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({ error: buildMissingAiProviderError() });
          return;
        }
        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: stimulusImagePart
            ? [
                {
                  type: 'image',
                  mime_type: stimulusImagePart.mimeType,
                  data: stimulusImagePart.data,
                },
                {
                  type: 'text',
                  text: prompt,
                },
              ]
            : prompt,
          system_instruction: syntheticSystemInstruction,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: syntheticJsonSchema,
          },
        });

        const rawOutput = stripJsonCodeFence(interaction.output_text ?? '{}');
        parsed = JSON.parse(rawOutput) as RawSyntheticPayload;
      }
      const scrub = (val: unknown, maxLen: number, fallback = '') =>
        scrubPiiText(typeof val === 'string' && val.trim() ? val.trim() : fallback)
          .scrubbed.slice(0, maxLen);

      const overallReadinessScore = Math.min(
        100,
        Math.max(0, Math.round(Number(parsed.overallReadinessScore) || 74))
      );
      const executiveSummary = scrub(
        parsed.executiveSummary,
        1200,
        'Synthetic pre-test completed. Review predicted friction points before recruiting human participants.'
      );
      const scriptWarnings = (Array.isArray(parsed.scriptWarnings) ? parsed.scriptWarnings : [])
        .slice(0, 6)
        .map((w) => scrub(w, 280))
        .filter(Boolean);

      const rawReactions = Array.isArray(parsed.personaReactions) ? parsed.personaReactions : [];
      const personaReactions = personas.map((p, idx) => {
        const match =
          rawReactions.find((r) => r?.personaId === p.id) ||
          rawReactions.find(
            (r) => typeof r?.personaName === 'string' && r.personaName.toLowerCase() === p.name.toLowerCase()
          ) ||
          rawReactions[idx];

        const rawOutcome = match?.predictedOutcome;
        const predictedOutcome: 'Completed Smoothly' | 'Completed with Friction' | 'Likely Drop-Off' =
          rawOutcome === 'Completed Smoothly' || rawOutcome === 'Likely Drop-Off'
            ? rawOutcome
            : 'Completed with Friction';

        return {
          personaId: p.id,
          personaName: p.name,
          personaRole: p.role,
          predictedOutcome,
          confidenceScore: Math.min(5, Math.max(1, Math.round(Number(match?.confidenceScore) || 3))),
          simulatedResponse: scrub(
            match?.simulatedResponse,
            1000,
            'I would want clearer instructions before completing this step.'
          ),
          hesitationTrigger: scrub(
            match?.hesitationTrigger,
            320,
            'Unclear progression cue or terminology.'
          ),
          accessibilityOrTrustNote: scrub(
            match?.accessibilityOrTrustNote,
            320,
            'Verify explicit labels and transparent privacy notices.'
          ),
        };
      });

      const predictedFrictions = (
        Array.isArray(parsed.predictedFrictions) ? parsed.predictedFrictions : []
      )
        .slice(0, 6)
        .map((f) => {
          const severity: 'Critical' | 'Opportunity' | 'Positive' =
            f?.severity === 'Critical' || f?.severity === 'Positive' ? f.severity : 'Opportunity';
          return {
            title: scrub(f?.title, 180, 'Predicted pre-test friction'),
            description: scrub(f?.description, 600, 'Validate this hypothesis with real human participants.'),
            severity,
            affectedPersonas: (Array.isArray(f?.affectedPersonas) ? f.affectedPersonas : [])
              .slice(0, 4)
              .map((name) => scrub(name, 80))
              .filter(Boolean),
          };
        });

      res.json({
        provider: providerLabel,
        isSynthetic: true,
        hoursMetered: 0.5,
        overallReadinessScore,
        executiveSummary,
        scriptWarnings,
        personaReactions,
        predictedFrictions,
      });
    } catch (error) {
      const upstreamStatus =
        typeof (error as { status?: unknown })?.status === 'number'
          ? (error as { status: number }).status
          : 0;
      const rawMessage =
        error instanceof Error && error.message.trim()
          ? error.message.trim()
          : 'Failed to run Gemini synthetic dry-run.';
      console.error('[synthetic-dry-run] Gemini error:', upstreamStatus || 502, rawMessage);
      const status =
        upstreamStatus === 429 ? 429 : upstreamStatus === 401 || upstreamStatus === 403 ? 502 : 502;
      res.status(status).json({ error: rawMessage.slice(0, 400) });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin User Authentication Directory (List Pending/Unverified & Delete User)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/auth-users', async (req: Request, res: Response) => {
    const authResult = await verifyAdminCaller(req);
    if ('error' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.json({ users: [], iamRequired: true });
      return;
    }

    try {
      const listResult = await adminAuth.listUsers(1000);
      const users = listResult.users.map((u) => ({
        uid: u.uid,
        email: u.email || '',
        displayName: u.displayName || (u.email ? u.email.split('@')[0] : 'Workspace Member'),
        emailVerified: Boolean(u.emailVerified),
        disabled: Boolean(u.disabled),
        provider: u.providerData?.[0]?.providerId || 'password',
        createdAt: u.metadata.creationTime || '',
        lastSignInAt: u.metadata.lastSignInTime || '',
      }));
      res.json({ users, iamRequired: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isIamError =
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('insufficient-permission') ||
        msg.includes('Could not load the default credentials') ||
        msg.includes('credential');
      if (isIamError) {
        res.json({ users: [], iamRequired: true });
        return;
      }
      res.status(502).json({ error: 'Unable to fetch Firebase Authentication users.' });
    }
  });

  app.delete('/api/admin/users/:uid', async (req: Request, res: Response) => {
    const authResult = await verifyAdminCaller(req);
    if ('error' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const rawUid = req.params.uid;
    const targetUid = typeof rawUid === 'string' ? rawUid.trim() : '';
    if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'Invalid target user ID.' });
      return;
    }

    if (targetUid === authResult.decoded.uid) {
      res.status(400).json({
        error: 'Use Account Settings to remove your own account.',
      });
      return;
    }

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      res.json({ deletedAuth: false, iamRequired: true });
      return;
    }

    try {
      try {
        const targetUser = await adminAuth.getUser(targetUid);
        if (targetUser.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL) {
          res.status(403).json({ error: 'The protected Root Admin account cannot be removed.' });
          return;
        }
      } catch (lookupErr) {
        const lookupMsg = lookupErr instanceof Error ? lookupErr.message : String(lookupErr);
        if (lookupMsg.includes('auth/user-not-found')) {
          res.json({ deletedAuth: true, alreadyAbsent: true });
          return;
        }
        throw lookupErr;
      }

      await adminAuth.deleteUser(targetUid);
      res.json({ deletedAuth: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/user-not-found')) {
        res.json({ deletedAuth: true, alreadyAbsent: true });
        return;
      }
      const isIamError =
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('insufficient-permission') ||
        msg.includes('Could not load the default credentials') ||
        msg.includes('credential');
      if (isIamError) {
        res.json({ deletedAuth: false, iamRequired: true });
        return;
      }
      res.status(502).json({ error: 'Unable to delete Firebase Auth user account.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Public Compliance Demo Lead Capture
  // ---------------------------------------------------------------------------
  app.post('/api/demo-request', billingRateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      email?: unknown;
      organisation?: unknown;
      plan?: unknown;
      billing?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
    const organisation =
      typeof body.organisation === 'string' ? body.organisation.trim().slice(0, 160) : '';
    const plan = typeof body.plan === 'string' ? body.plan.trim().slice(0, 40) : 'regulated';
    const billing = body.billing === 'monthly' ? 'monthly' : 'annual';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }
    if (!organisation) {
      res.status(400).json({ error: 'Please enter your organisation name.' });
      return;
    }

    let persisted = false;
    const adminDb = getFirebaseAdminDb();
    if (adminDb) {
      try {
        const docId = `demo_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await adminDb.collection('demoRequests').doc(docId).set({
          email,
          organisation,
          plan,
          billing,
          status: 'New',
          createdAt: FieldValue.serverTimestamp(),
        });
        persisted = true;
      } catch {
        // Non-blocking if IAM roles are not granted on service account
      }
    }

    let notified = false;
    const emailConfig = getEmailProviderConfig();
    const notifyRecipient =
      process.env.DEMO_REQUEST_TO_EMAIL?.trim() ||
      (emailConfig?.kind === 'smtp' ? emailConfig.user : '') ||
      ROOT_ADMIN_EMAIL;

    if (emailConfig && notifyRecipient) {
      const stripHeaderControls = (value: string, replaceWith: string): string =>
        Array.from(value, (ch) => {
          const code = ch.charCodeAt(0);
          return code < 32 || code === 127 ? replaceWith : ch;
        })
          .join('')
          .replace(/\s+/g, replaceWith ? ' ' : '')
          .trim();
      const cleanHeaderOrg = stripHeaderControls(organisation, ' ').slice(0, 120);
      const cleanHeaderEmail = stripHeaderControls(email, '').slice(0, 160);
      const safeEmail = escapeHtml(cleanHeaderEmail);
      const safeOrg = escapeHtml(cleanHeaderOrg);
      const safePlan = escapeHtml(plan);
      const safeBilling = escapeHtml(billing);
      const subject = `LyndaPlus Compliance Demo Request — ${cleanHeaderOrg}`;
      const text = [
        `New Compliance Demo request received:`,
        `Organisation: ${cleanHeaderOrg}`,
        `Work email: ${cleanHeaderEmail}`,
        `Plan: ${plan} (${billing})`,
      ].join('\n');
      const html = `<p><strong>New Compliance Demo request received</strong></p><ul><li><strong>Organisation:</strong> ${safeOrg}</li><li><strong>Work email:</strong> ${safeEmail}</li><li><strong>Plan:</strong> ${safePlan} (${safeBilling})</li></ul>`;

      try {
        if (emailConfig.kind === 'resend') {
          const resendRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${emailConfig.apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: emailConfig.from,
              to: [notifyRecipient],
              reply_to: cleanHeaderEmail,
              subject,
              html,
              text,
            }),
            redirect: 'manual',
            signal: AbortSignal.timeout(15000),
          });
          notified = resendRes.ok;
        } else {
          const transporter = nodemailer.createTransport({
            host: emailConfig.host,
            port: emailConfig.port,
            secure: emailConfig.secure,
            auth: { user: emailConfig.user, pass: emailConfig.pass },
          });
          await transporter.sendMail({
            from: emailConfig.from,
            to: notifyRecipient,
            replyTo: cleanHeaderEmail,
            subject,
            html,
            text,
          });
          notified = true;
        }
      } catch {
        // Non-blocking fallback
      }
    }

    res.status(201).json({
      received: true,
      persisted,
      notified,
    });
  });

  // ---------------------------------------------------------------------------
  // Admin Platform Status (booleans only — verified admins only)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/system-status', async (req: Request, res: Response) => {
    const authResult = await verifyAdminCaller(req);
    if ('error' in authResult) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const stripeDiag = inspectStripeSecretKey();
    const ollamaCfg = getOllamaConfig();
    const activeAiProvider = resolveActiveAiProvider();
    res.json({
      geminiConfigured: Boolean(getGeminiApiKey()),
      ollamaConfigured: Boolean(ollamaCfg),
      ollamaModel: ollamaCfg?.model ?? null,
      activeAiProvider,
      stripeConfigured: stripeDiag.configured,
      stripeStatusReason: stripeDiag.reason,
      stripeWebhookConfigured: Boolean(getStripeWebhookSecret()),
      figmaConfigured: Boolean(process.env.FIGMA_ACCESS_TOKEN?.trim()),
      emailDeliveryConfigured: Boolean(getEmailProviderConfig()),
      environment: NODE_ENV,
      firestoreRegion: 'europe-west2',
      serverTimeIso: new Date().toISOString(),
    });
  });

  // Error handler for unexpected Express errors on /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const message =
      NODE_ENV === 'production'
        ? 'Internal server error.'
        : err instanceof Error
          ? err.message
          : 'Internal server error.';
    res.status(500).json({ error: message });
  });

  if (NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    // Prevent spurious "[vite] Error: WebSocket closed without opened" errors in proxied previews where HMR WS is disabled
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const safeCode = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const FIREBASE_AUTH_ORIGIN = 'https://gen-lang-client-0445571999.firebaseapp.com';
    const proxyFirebaseAuth = async (req: Request, res: Response) => {
      try {
        const targetUrl = new URL(req.originalUrl, FIREBASE_AUTH_ORIGIN);
        if (targetUrl.origin !== FIREBASE_AUTH_ORIGIN) {
          res.status(400).json({ error: 'Invalid authentication proxy path.' });
          return;
        }
        const forwardHeaders: Record<string, string> = {};
        const passHeaders = ['accept', 'accept-language', 'content-type', 'cookie', 'user-agent'];
        for (const name of passHeaders) {
          const val = req.headers[name];
          if (typeof val === 'string') {
            forwardHeaders[name] = val;
          }
        }
        if (req.ip) {
          forwardHeaders['x-forwarded-for'] = req.ip;
        }
        forwardHeaders['x-forwarded-proto'] = req.protocol || 'https';

        let body: string | undefined;
        if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
          if (typeof req.body === 'string') {
            body = req.body;
          } else if (
            typeof req.headers['content-type'] === 'string' &&
            req.headers['content-type'].includes('application/x-www-form-urlencoded') &&
            req.body &&
            typeof req.body === 'object'
          ) {
            body = new URLSearchParams(req.body as Record<string, string>).toString();
          } else if (Object.keys(req.body as Record<string, unknown>).length > 0) {
            body = JSON.stringify(req.body);
          }
        }

        const upstream = await fetch(targetUrl.toString(), {
          method: req.method,
          headers: forwardHeaders,
          body,
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });

        res.status(upstream.status);
        upstream.headers.forEach((value, key) => {
          const lower = key.toLowerCase();
          if (
            lower !== 'transfer-encoding' &&
            lower !== 'content-encoding' &&
            lower !== 'content-length'
          ) {
            res.setHeader(key, value);
          }
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to reach Firebase Auth handler.';
        res.status(502).json({ error: message });
      }
    };

    app.use('/__/auth', (req, res) => {
      void proxyFirebaseAuth(req, res);
    });
    app.use('/__/firebase', (req, res) => {
      void proxyFirebaseAuth(req, res);
    });

    const distDir = path.join(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
        fallthrough: false,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith('/sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[lynda-plus] Server listening on http://0.0.0.0:${PORT} (${NODE_ENV})`);
  });
}

void startServer();
