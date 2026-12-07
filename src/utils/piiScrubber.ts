export interface PiiScrubResult {
  scrubbed: string;
  redactionCount: number;
}

const PII_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  // Email addresses
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  // IBANs (2-letter country code, 2 check digits, 11-30 alphanumeric BBAN chars, optional spaces/hyphens)
  {
    pattern: /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){2,7}(?:[ -]?[A-Z0-9]{1,4})?\b/g,
    replacement: '[REDACTED_IBAN]',
  },
  // Payment card numbers (13 to 19 digits, optionally grouped by spaces or hyphens)
  {
    pattern: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
    replacement: '[REDACTED_CARD]',
  },
  // UK & EU phone numbers (international +44/+33/+49 etc. or UK national 01/02/03/07/08 formats)
  {
    pattern:
      /(?<!\w)(?:\+(?:44|3[0-9]|4[0-9])[\s.-]?(?:\(0\)[\s.-]?)?(?:\d[\s.-]?){8,11}\d|0(?:7\d{3}|1\d{3}|2\d{2}|3\d{2}|8\d{2})[\s.-]?\d{3}[\s.-]?\d{3,4})(?!\w)/g,
    replacement: '[REDACTED_PHONE]',
  },
];

/**
 * Redacts common PII patterns (emails, IBANs, payment card numbers, and UK/EU phone numbers)
 * client-side before transcripts or notes leave the browser.
 */
export function scrubPii(text: string): PiiScrubResult {
  let scrubbed = text;
  let redactionCount = 0;

  for (const { pattern, replacement } of PII_PATTERNS) {
    scrubbed = scrubbed.replace(pattern, () => {
      redactionCount += 1;
      return replacement;
    });
  }

  return { scrubbed, redactionCount };
}
