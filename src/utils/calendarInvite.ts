import type { ResearchSession } from '../data/mockData';

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += value[i];
    }
  }
  return out;
}

function escapeIcsText(value: string): string {
  return stripControlChars(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function parseSessionStart(scheduledAt: string): Date {
  const raw = scheduledAt.trim();
  const fallback = () => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(11, 0, 0, 0);
    return d;
  };

  if (!raw || /^(live now|completed|pending|tbd)/i.test(raw)) {
    return fallback();
  }

  // Handle standard ISO or datetime-local values first
  const directMs = Date.parse(raw);
  if (!Number.isNaN(directMs)) {
    return new Date(directMs);
  }

  // Handle display strings like "Tue, 8 Dec, 11:30" or "Thu, 10 Dec · 14:00"
  const normalised = raw
    .replace(/^[A-Za-z]{3},\s*/, '')
    .replace(/[·•]/g, ' ')
    .replace(/,\s*/g, ' ');
  const year = new Date().getFullYear();
  const withYearMs = Date.parse(`${normalised} ${year}`);
  if (!Number.isNaN(withYearMs)) {
    return new Date(withYearMs);
  }

  return fallback();
}

function parseDurationMinutes(duration: string): number {
  const match = duration.match(/(\d{1,3})/);
  if (!match) return 45;
  const mins = Number.parseInt(match[1], 10);
  if (Number.isNaN(mins)) return 45;
  return Math.min(180, Math.max(15, mins));
}

export function buildSessionIcsContent(session: ResearchSession, joinUrl?: string): string {
  const start = parseSessionStart(session.scheduledAt);
  const durationMins = parseDurationMinutes(session.duration);
  const end = new Date(start.getTime() + durationMins * 60_000);
  const dtStamp = formatIcsUtc(new Date());

  const safeJoinUrl =
    joinUrl && /^https?:\/\//i.test(joinUrl.trim()) ? joinUrl.trim() : '';

  const summary = `LyndaPlus Research Session: ${session.studyName} (${session.participantName})`;
  const descriptionLines = [
    `Study: ${session.studyName}`,
    `Participant: ${session.participantName}`,
    `Duration: ${durationMins} minutes`,
    `Privacy Shield: ${session.privacyShield ? 'Active (face blur & PII scrubbing enabled)' : 'Standard recording'}`,
  ];
  if (safeJoinUrl) {
    descriptionLines.push(`Participant Recording Booth: ${safeJoinUrl}`);
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LyndaPlus//Research Operations//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(session.id)}@lyndaplus.app`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    ...(safeJoinUrl
      ? [`LOCATION:${escapeIcsText(safeJoinUrl)}`, `URL:${escapeIcsText(safeJoinUrl)}`]
      : ['LOCATION:LyndaPlus Live Moderation Studio']),
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];

  return lines.join('\r\n');
}

export function downloadSessionIcs(session: ResearchSession, joinUrl?: string): void {
  const ics = buildSessionIcsContent(session, joinUrl);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  const slug = `${session.studyName}-${session.participantName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `lyndaplus-${slug || 'session'}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
