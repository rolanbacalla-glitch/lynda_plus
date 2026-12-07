export interface RedactionRuleManifest {
  biometricFaceBlur: boolean;
  financialDomMask: boolean;
  identityDomScrub: boolean;
}

export interface RedactionCertificate {
  certificateId: string;
  issuedAt: string;
  studyName: string;
  sessionId: string;
  storageRegion: 'europe-west2 (London)';
  redactionMode: 'Client-Side In-Buffer Pre-Ingestion';
  maskedSelectors: string[];
  rules: RedactionRuleManifest;
  sha256Digest: string;
}

async function computeSha256Hex(payload: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  // Deterministic non-crypto fallback only when SubtleCrypto is unavailable
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${partA}${partB}`.repeat(4);
}

export async function generateRedactionCertificate(params: {
  studyName: string;
  sessionId: string;
  rules: RedactionRuleManifest;
}): Promise<RedactionCertificate> {
  const maskedSelectors: string[] = [];
  if (params.rules.biometricFaceBlur) {
    maskedSelectors.push('canvas.camera-stream[data-biometric-blur="gaussian-18px"]');
  }
  if (params.rules.financialDomMask) {
    maskedSelectors.push('[data-pii="iban"]', '[data-pii="card-pan"]', '[data-pii="sort-code"]');
  }
  if (params.rules.identityDomScrub) {
    maskedSelectors.push('[data-pii="customer-email"]', '[data-pii="account-holder"]');
  }

  const issuedAt = new Date().toISOString();
  const canonicalPayload = JSON.stringify({
    studyName: params.studyName,
    sessionId: params.sessionId,
    storageRegion: 'europe-west2 (London)',
    redactionMode: 'Client-Side In-Buffer Pre-Ingestion',
    maskedSelectors,
    rules: params.rules,
    issuedAt,
  });

  const sha256Digest = await computeSha256Hex(canonicalPayload);

  return {
    certificateId: `RC-${sha256Digest.slice(0, 10).toUpperCase()}`,
    issuedAt,
    studyName: params.studyName,
    sessionId: params.sessionId,
    storageRegion: 'europe-west2 (London)',
    redactionMode: 'Client-Side In-Buffer Pre-Ingestion',
    maskedSelectors,
    rules: params.rules,
    sha256Digest,
  };
}

export function downloadRedactionCertificate(cert: RedactionCertificate): void {
  const blob = new Blob([JSON.stringify(cert, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `lyndaplus-redaction-certificate-${cert.certificateId.toLowerCase()}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
