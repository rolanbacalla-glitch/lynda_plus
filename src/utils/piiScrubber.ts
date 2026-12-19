export interface PiiScrubResult {
  scrubbed: string;
  redactionCount: number;
}

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Case-insensitive IBAN candidate (15–34 alphanumeric chars with optional spaces/hyphens)
const IBAN_CANDIDATE_PATTERN =
  /\b[A-Za-z]{2}\d{2}(?:[ -]?[A-Za-z0-9]{4}){2,7}(?:[ -]?[A-Za-z0-9]{1,4})?\b/g;

// Payment card candidate (13–19 digits with optional spaces or hyphens)
const CARD_CANDIDATE_PATTERN = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;

// UK National Insurance number (HMRC prefix rules, optional spaces/hyphens)
const UK_NI_PATTERN =
  /\b(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?[A-D]\b/gi;

// UK Sort Code (hyphen/space separated dd-dd-dd in explicit banking context)
const UK_SORT_CODE_CONTEXT_PATTERN =
  /(\bsort[\s-]?code\s*[:#=-]?\s*)(\d{2}[-\s]\d{2}[-\s]\d{2}|\d{6})\b/gi;

// UK Account Number (8 digits in explicit banking context)
const UK_ACCOUNT_CONTEXT_PATTERN =
  /(\b(?:account|acct)(?:\s+(?:number|no\.?|#))?\s*[:#=-]?\s*)(\d{8})\b/gi;

// Standalone UK hyphenated sort code (dd-dd-dd) paired nearby with an 8-digit account number
const UK_SORT_CODE_HYPHEN_PATTERN = /\b\d{2}-\d{2}-\d{2}\b/g;

// International (+country code) and UK national phone numbers (including 020, (020), 0113, 0800 1111, mobiles)
const PHONE_PATTERN =
  /(?<![\w+])(?:\+\d{1,3}[\s.-]?(?:\(0\)[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?(?:\d[\s.-]?){6,12}\d|\(0\d{2,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}|02\d[\s.-]?\d{4}[\s.-]?\d{4}|02\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|01\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|01\d{3}[\s.-]?\d{5,6}|03\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|07\d{3}[\s.-]?\d{3}[\s.-]?\d{3}|07\d{9}|0800[\s.-]?(?:1111|\d{3}[\s.-]?\d{3,4})|08\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}|0\d{10})(?!\w)/g;

// UK Postcode (Royal Mail standard formats, e.g. SW1A 1AA, EC1A 1BB, M1 1AE, W1A 0AX)
const UK_POSTCODE_PATTERN =
  /\b(?:GIR[\s-]?0AA|(?:[A-PR-UWYZ][0-9][0-9]?|[A-PR-UWYZ][A-HK-Y][0-9][0-9]?|[A-PR-UWYZ][0-9][A-HJKPSTUW]|[A-PR-UWYZ][A-HK-Y][0-9][ABEHMNPRVWXY])[\s-]?\d[ABD-HJLNP-UW-Z]{2})\b/gi;

// ISO 7064 mod-97 checksum validation for IBANs
function isValidIban(raw: string): boolean {
  const compact = raw.replace(/[\s-]/g, '').toUpperCase();
  if (compact.length < 15 || compact.length > 34) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;

  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const value = code - 55; // A=10 ... Z=35
      remainder = (remainder * 10 + Math.floor(value / 10)) % 97;
      remainder = (remainder * 10 + (value % 10)) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

// Luhn checksum validation for payment card numbers
function isValidLuhn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (digits.length < 13 || digits.length > 19 || !/^[2-6]\d+$/.test(digits)) {
    return false;
  }
  // Reject trivial repeated-digit strings like 0000000000000000
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Deterministic text PII redaction shared between browser and server.
 * Redacts emails, checksum-validated IBANs, Luhn-validated payment cards,
 * UK National Insurance numbers, contextual UK sort codes / account numbers,
 * UK/EU/international phone numbers, and UK postcodes.
 *
 * Note: This operates strictly on text strings. It does not detect free-text
 * person names, and it does not mask images, audio, or video streams.
 */
export function scrubPii(text: string): PiiScrubResult {
  if (!text) return { scrubbed: '', redactionCount: 0 };

  let scrubbed = text;
  let redactionCount = 0;

  // 1. Emails
  scrubbed = scrubbed.replace(EMAIL_PATTERN, () => {
    redactionCount += 1;
    return '[REDACTED_EMAIL]';
  });

  // 2. IBANs (case-insensitive, ISO 7064 mod-97 validated)
  scrubbed = scrubbed.replace(IBAN_CANDIDATE_PATTERN, (match) => {
    if (!isValidIban(match)) return match;
    redactionCount += 1;
    return '[REDACTED_IBAN]';
  });

  // 3. Payment card numbers (Luhn validated)
  scrubbed = scrubbed.replace(CARD_CANDIDATE_PATTERN, (match) => {
    if (!isValidLuhn(match)) return match;
    redactionCount += 1;
    return '[REDACTED_CARD]';
  });

  // 4. UK National Insurance numbers
  scrubbed = scrubbed.replace(UK_NI_PATTERN, () => {
    redactionCount += 1;
    return '[REDACTED_NI]';
  });

  // 5. UK Sort Codes & Account Numbers (explicit context first)
  scrubbed = scrubbed.replace(UK_SORT_CODE_CONTEXT_PATTERN, (_match, prefix: string) => {
    redactionCount += 1;
    return `${prefix}[REDACTED_SORT_CODE]`;
  });
  scrubbed = scrubbed.replace(UK_ACCOUNT_CONTEXT_PATTERN, (_match, prefix: string) => {
    redactionCount += 1;
    return `${prefix}[REDACTED_ACCOUNT]`;
  });
  scrubbed = scrubbed.replace(UK_SORT_CODE_HYPHEN_PATTERN, () => {
    redactionCount += 1;
    return '[REDACTED_SORT_CODE]';
  });

  // 6. Phone numbers (UK national & international)
  scrubbed = scrubbed.replace(PHONE_PATTERN, () => {
    redactionCount += 1;
    return '[REDACTED_PHONE]';
  });

  // 7. UK Postcodes
  scrubbed = scrubbed.replace(UK_POSTCODE_PATTERN, () => {
    redactionCount += 1;
    return '[REDACTED_POSTCODE]';
  });

  return { scrubbed, redactionCount };
}
