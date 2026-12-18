import type {
  ClickTargetZone,
  FiveSecondConfig,
  InterviewSection,
  StudyResponse,
  UsabilityTaskItem,
  UsabilityTaskResult,
} from '../data/mockData';

export const DEFAULT_FIVE_SECOND_CONFIG: FiveSecondConfig = {
  collectImpressionWords: true,
  recognitionQuestion: '',
  recognitionOptions: [],
  correctOptionIndex: -1,
};

export const DEFAULT_INTERVIEW_SECTIONS: InterviewSection[] = [
  {
    id: 'sec_warmup',
    phase: 'Warm-up',
    title: 'Context & Recent Role Workflow',
    durationMinutes: 5,
    prompts: ['Tell me about the last time you handled this workflow in your current role.'],
  },
  {
    id: 'sec_core',
    phase: 'Core Discovery',
    title: 'Walkthrough & Friction Points',
    durationMinutes: 15,
    prompts: [
      'Walk me through the steps you took and where things slowed down.',
      'What tools or workarounds did you rely on to get to an outcome?',
    ],
  },
  {
    id: 'sec_wrap',
    phase: 'Wrap-up',
    title: 'Unmet Needs & Priorities',
    durationMinutes: 5,
    prompts: [
      'If you were explaining the biggest gap in your current process to a teammate, what would you highlight?',
    ],
  },
];

export function sanitizeClickTargetZone(raw: unknown): ClickTargetZone | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const x = Number(obj.x);
  const y = Number(obj.y);
  const width = Number(obj.width);
  const height = Number(obj.height);
  if (![x, y, width, height].every(Number.isFinite)) return undefined;
  const clampedX = Math.min(98, Math.max(0, Math.round(x)));
  const clampedY = Math.min(98, Math.max(0, Math.round(y)));
  const clampedW = Math.min(100 - clampedX, Math.max(2, Math.round(width)));
  const clampedH = Math.min(100 - clampedY, Math.max(2, Math.round(height)));
  const label =
    typeof obj.label === 'string' && obj.label.trim()
      ? obj.label.trim().slice(0, 80)
      : 'Target Area';
  return {
    label,
    x: clampedX,
    y: clampedY,
    width: clampedW,
    height: clampedH,
  };
}

export function isClickInsideTargetZone(
  clickX: number,
  clickY: number,
  zone?: ClickTargetZone | null
): boolean {
  if (!zone || clickX < 0 || clickY < 0) return false;
  return (
    clickX >= zone.x &&
    clickX <= zone.x + zone.width &&
    clickY >= zone.y &&
    clickY <= zone.y + zone.height
  );
}

export function sanitizeFiveSecondConfig(raw: unknown): FiveSecondConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const collectImpressionWords = Boolean(obj.collectImpressionWords);
  const recognitionQuestion =
    typeof obj.recognitionQuestion === 'string' ? obj.recognitionQuestion.trim().slice(0, 240) : '';
  const recognitionOptions = Array.isArray(obj.recognitionOptions)
    ? obj.recognitionOptions
        .filter((opt): opt is string => typeof opt === 'string' && opt.trim().length > 0)
        .map((opt) => opt.trim().slice(0, 120))
        .slice(0, 5)
    : [];
  const rawCorrect = Number(obj.correctOptionIndex);
  const correctOptionIndex =
    Number.isFinite(rawCorrect) && rawCorrect >= 0 && rawCorrect < recognitionOptions.length
      ? Math.round(rawCorrect)
      : -1;

  if (!collectImpressionWords && (!recognitionQuestion || recognitionOptions.length < 2)) {
    return { collectImpressionWords: false, recognitionQuestion: '', recognitionOptions: [], correctOptionIndex: -1 };
  }

  return {
    collectImpressionWords,
    recognitionQuestion: recognitionOptions.length >= 2 ? recognitionQuestion : '',
    recognitionOptions: recognitionOptions.length >= 2 ? recognitionOptions : [],
    correctOptionIndex: recognitionOptions.length >= 2 ? correctOptionIndex : -1,
  };
}

export function sanitizeUsabilityTasks(raw: unknown): UsabilityTaskItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: UsabilityTaskItem[] = [];
  for (let i = 0; i < Math.min(raw.length, 10); i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const scenario = typeof obj.scenario === 'string' ? obj.scenario.trim().slice(0, 500) : '';
    if (!scenario) continue;
    const id =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(obj.id.trim())
        ? obj.id.trim()
        : `task_${i + 1}`;
    const expectedOutcome =
      typeof obj.expectedOutcome === 'string' ? obj.expectedOutcome.trim().slice(0, 240) : '';
    items.push({ id, scenario, expectedOutcome });
  }
  return items.length > 0 ? items : undefined;
}

const VALID_PHASES: InterviewSection['phase'][] = [
  'Warm-up',
  'Core Discovery',
  'Prototype Review',
  'Wrap-up',
];

export function sanitizeInterviewSections(raw: unknown): InterviewSection[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: InterviewSection[] = [];
  for (let i = 0; i < Math.min(raw.length, 8); i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const phase = VALID_PHASES.includes(obj.phase as InterviewSection['phase'])
      ? (obj.phase as InterviewSection['phase'])
      : 'Core Discovery';
    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 120)
        : phase;
    const durationMinutes = Math.min(60, Math.max(1, Math.round(Number(obj.durationMinutes) || 10)));
    const prompts = Array.isArray(obj.prompts)
      ? obj.prompts
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 500))
          .slice(0, 10)
      : [];
    const id =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(obj.id.trim())
        ? obj.id.trim()
        : `sec_${i + 1}`;
    items.push({ id, phase, title, durationMinutes, prompts });
  }
  return items.length > 0 ? items : undefined;
}

export function sanitizeTaskResults(raw: unknown): UsabilityTaskResult[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: UsabilityTaskResult[] = [];
  for (let i = 0; i < Math.min(raw.length, 10); i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const taskId =
      typeof obj.taskId === 'string' && obj.taskId.trim()
        ? obj.taskId.trim().slice(0, 40)
        : `task_${i + 1}`;
    const status = obj.status === 'gave_up' ? 'gave_up' : 'completed';
    const durationSec = Math.min(3600, Math.max(0, Math.round(Number(obj.durationSec) || 0)));
    const seq = Math.min(7, Math.max(1, Math.round(Number(obj.seq) || 5)));
    const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, 800) : '';
    out.push({ taskId, status, durationSec, seq, note });
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizeImpressionWords(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const words = raw
    .filter((w): w is string => typeof w === 'string')
    .map((w) => w.trim().replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 40))
    .filter((w) => w.length >= 2)
    .slice(0, 5);
  return words.length > 0 ? words : undefined;
}

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'also', 'and', 'any', 'are', 'because', 'been', 'before',
  'being', 'between', 'both', 'but', 'can', 'could', 'did', 'does', 'doing', 'done',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'into', 'its',
  'itself', 'just', 'like', 'looks', 'looked', 'made', 'make', 'more', 'most', 'much',
  'must', 'not', 'now', 'off', 'once', 'only', 'other', 'our', 'ours', 'out', 'over',
  'page', 'really', 'same', 'saw', 'screen', 'see', 'seen', 'should', 'some', 'such',
  'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there',
  'these', 'they', 'thing', 'things', 'think', 'this', 'those', 'through', 'time',
  'too', 'under', 'until', 'very', 'was', 'were', 'what', 'when', 'where', 'which',
  'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours',
]);

export interface WordFrequencyItem {
  word: string;
  count: number;
  pct: number;
}

export function computeRecallWordFrequency(
  responses: StudyResponse[]
): WordFrequencyItem[] {
  if (responses.length === 0) return [];
  const counts = new Map<string, number>();

  for (const resp of responses) {
    const seenInResponse = new Set<string>();
    const explicitWords = resp.impressionWords || [];
    for (const w of explicitWords) {
      const normalized = w.trim().toLowerCase();
      if (normalized.length >= 2 && !seenInResponse.has(normalized)) {
        seenInResponse.add(normalized);
        counts.set(normalized, (counts.get(normalized) || 0) + 1);
      }
    }
    if (explicitWords.length === 0 && resp.responseText) {
      const tokens = resp.responseText
        .toLowerCase()
        .replace(/q\d+:/g, ' ')
        .split(/[^a-z-]+/)
        .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
      for (const token of tokens) {
        if (!seenInResponse.has(token)) {
          seenInResponse.add(token);
          counts.set(token, (counts.get(token) || 0) + 1);
        }
      }
    }
  }

  return Array.from(counts.entries())
    .map(([word, count]) => ({
      word,
      count,
      pct: Math.round((count / responses.length) * 100),
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 18);
}

export function extractFirstClickSeconds(resp: StudyResponse): number | null {
  if (typeof resp.firstClickMs === 'number' && resp.firstClickMs > 0) {
    return Math.round((resp.firstClickMs / 1000) * 10) / 10;
  }
  const match = resp.responseText.match(/\[First-Click:\s*([0-9]+(?:\.[0-9]+)?)s/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Math.round(raw * 10) / 10;
}
