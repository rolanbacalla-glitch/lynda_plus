import { auth } from '../firebase';

export interface BillingSessionResult {
  mode: 'live' | 'demo';
  url?: string;
  sessionId?: string;
  message: string;
}

export type StripeStatusReason =
  | 'ready'
  | 'missing'
  | 'key_id_not_secret'
  | 'publishable_key'
  | 'invalid_format';

export interface BillingStatusResult {
  stripeConfigured: boolean;
  stripeStatusReason: StripeStatusReason;
  stripeMessage: string;
  emailDeliveryConfigured: boolean;
}

const getApiBaseUrl = (): string => {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!raw) return '';
  return raw.replace(/\/+$/, '');
};

async function getBearerAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    try {
      const idToken = await user.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Server will enforce auth check and return a clear 401
    }
  }
  return headers;
}

export async function fetchBillingStatus(): Promise<BillingStatusResult> {
  const apiBase = getApiBaseUrl();
  const response = await fetch(`${apiBase}/api/billing/status`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Unable to check billing configuration (${response.status}).`);
  }
  return (await response.json()) as BillingStatusResult;
}

export async function createCheckoutSession(
  packId: string,
  userEmail?: string
): Promise<BillingSessionResult> {
  const apiBase = getApiBaseUrl();
  const headers = await getBearerAuthHeaders();

  const response = await fetch(`${apiBase}/api/stripe/checkout`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ packId, userEmail }),
  });

  if (!response.ok) {
    let errorDetail = `Checkout request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string; message?: string };
      if (payload.error || payload.message) {
        errorDetail = payload.error || payload.message || errorDetail;
      }
    } catch {
      // Fall back to status-based error message.
    }
    throw new Error(errorDetail);
  }

  const data = (await response.json()) as { url?: string; sessionId?: string };

  return {
    mode: 'live',
    url: data.url,
    sessionId: data.sessionId,
    message: 'Redirecting to secure Stripe Checkout…',
  };
}

export interface VerifiedCheckoutResult {
  verified: boolean;
  alreadyClaimed: boolean;
  serverCredited?: boolean;
  sessionId: string;
  packId: string;
  packLabel: string;
  hours: number;
  amountTotal?: number;
}

export async function verifyCheckoutSession(sessionId: string): Promise<VerifiedCheckoutResult> {
  const apiBase = getApiBaseUrl();
  const headers = await getBearerAuthHeaders();

  const response = await fetch(`${apiBase}/api/stripe/verify-session`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionId }),
  });

  if (!response.ok) {
    let errorDetail = `Payment verification failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string; message?: string };
      if (payload.error || payload.message) {
        errorDetail = payload.error || payload.message || errorDetail;
      }
    } catch {
      // Fall back to status-based error message.
    }
    throw new Error(errorDetail);
  }

  return (await response.json()) as VerifiedCheckoutResult;
}

export async function openBillingPortal(userEmail?: string): Promise<BillingSessionResult> {
  const apiBase = getApiBaseUrl();
  const headers = await getBearerAuthHeaders();

  const response = await fetch(`${apiBase}/api/stripe/portal`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ userEmail }),
  });

  if (!response.ok) {
    let errorDetail = `Billing portal request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string; message?: string };
      if (payload.error || payload.message) {
        errorDetail = payload.error || payload.message || errorDetail;
      }
    } catch {
      // Fall back to status-based error message.
    }
    throw new Error(errorDetail);
  }

  const data = (await response.json()) as { url?: string };

  return {
    mode: 'live',
    url: data.url,
    message: 'Opening Stripe Billing Portal…',
  };
}

export interface ServerVoucherRedeemResponse {
  serverHandled: boolean;
  fallbackClient?: boolean;
  serverCredited?: boolean;
  code?: string;
  rewardType?: 'Hours' | 'PercentOff' | 'PlanUpgradeDays';
  rewardValue?: number;
  description?: string;
}

export async function redeemVoucherWithServer(
  code: string
): Promise<ServerVoucherRedeemResponse> {
  const apiBase = getApiBaseUrl();
  const headers = await getBearerAuthHeaders();

  const response = await fetch(`${apiBase}/api/billing/redeem-voucher`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ code }),
  });

  if (!response.ok) {
    let errorDetail = `Unable to redeem voucher code (${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string; message?: string };
      if (payload.error || payload.message) {
        errorDetail = payload.error || payload.message || errorDetail;
      }
    } catch {
      // Fall back to status-based error message.
    }
    throw new Error(errorDetail);
  }

  return (await response.json()) as ServerVoucherRedeemResponse;
}
