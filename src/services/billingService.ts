export interface BillingSessionResult {
  mode: 'live' | 'demo';
  url?: string;
  sessionId?: string;
  message: string;
}

const getApiBaseUrl = (): string | null => {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
};

export async function createCheckoutSession(
  packId: string,
  userEmail?: string
): Promise<BillingSessionResult> {
  const apiBase = getApiBaseUrl();

  if (!apiBase) {
    return {
      mode: 'demo',
      message: 'Demo mode active: synthesis hours applied locally without charging a payment method.',
    };
  }

  const response = await fetch(`${apiBase}/api/stripe/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

export async function openBillingPortal(userEmail?: string): Promise<BillingSessionResult> {
  const apiBase = getApiBaseUrl();

  if (!apiBase) {
    return {
      mode: 'demo',
      message: 'Demo mode active: Stripe Billing Portal requires a configured billing API endpoint.',
    };
  }

  const response = await fetch(`${apiBase}/api/stripe/portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
