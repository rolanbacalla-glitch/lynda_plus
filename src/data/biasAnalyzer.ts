import type { StudyMethod } from './mockData';

export interface BiasAuditResult {
  status: 'neutral' | 'warning' | 'biased';
  score: number;
  category: string;
  matchedPhrase?: string;
  explanation: string;
  suggestion?: string;
}

interface BiasRule {
  pattern: RegExp;
  category: string;
  severity: 'warning' | 'biased';
  penalty: number;
  explanation: string;
  rewrite: (original: string) => string;
}

const BIAS_RULES: BiasRule[] = [
  {
    pattern: /\b(how much (did|do) you (enjoy|love|like)|enjoyed|loved)\b/i,
    category: 'Positive Framing Bias',
    severity: 'biased',
    penalty: 58,
    explanation:
      'Presupposes a positive emotional outcome and nudges participants to validate the design instead of reporting friction.',
    rewrite: () => 'Walk me through your experience completing this flow from start to finish.',
  },
  {
    pattern: /\b(frustrating|annoying|confusing|broken|hard to use|difficult)\b/i,
    category: 'Negative Priming',
    severity: 'biased',
    penalty: 46,
    explanation:
      'Introduces negative emotional vocabulary before the participant has framed the moment in their own words.',
    rewrite: () => 'What stood out to you while navigating that step, and what did you expect to happen?',
  },
  {
    pattern: /\b(easy|simple|intuitive|clean|fast|seamless|helpful)\b/i,
    category: 'Leading Adjective',
    severity: 'warning',
    penalty: 32,
    explanation:
      'Evaluative adjectives anchor the participant toward agreeing with your internal team vocabulary.',
    rewrite: () => 'How would you describe the process of finding and using this feature?',
  },
  {
    pattern: /\b(would you use|would you buy|would you pay|do you think you would)\b/i,
    category: 'Hypothetical Intent Bias',
    severity: 'warning',
    penalty: 36,
    explanation:
      'Participants reliably overestimate future behaviour. Anchor questions in recent past behaviour instead.',
    rewrite: () => 'Tell me about the last time you solved this problem. What tools or workarounds did you use?',
  },
  {
    pattern: /\b(don't you think|wouldn't you agree|isn't it better|obviously)\b/i,
    category: 'Confirmation Prompt',
    severity: 'biased',
    penalty: 64,
    explanation:
      'Directly solicits agreement with the moderator’s hypothesis, invalidating qualitative independence.',
    rewrite: () => 'How does this compare to the workflow you currently rely on?',
  },
  {
    pattern: /\b(best|worst|favou?rite|always|never)\b/i,
    category: 'Extreme Quantifier',
    severity: 'warning',
    penalty: 24,
    explanation:
      'Absolute phrasing pushes participants toward binary answers rather than nuanced situational recall.',
    rewrite: () => 'Which part of this workflow worked well for you, and where did you hesitate?',
  },
];

export function auditResearchQuestion(input: string, method?: StudyMethod): BiasAuditResult {
  const trimmed = input.trim();
  if (trimmed.length < 8) {
    return {
      status: 'neutral',
      score: 100,
      category: 'Awaiting Input',
      explanation:
        'Enter a full research question to check for leading phrasing, priming, double-barrelled prompts, or method fit.',
    };
  }

  for (const rule of BIAS_RULES) {
    const match = trimmed.match(rule.pattern);
    if (match) {
      return {
        status: rule.severity,
        score: Math.max(18, 100 - rule.penalty),
        category: rule.category,
        matchedPhrase: match[0],
        explanation: rule.explanation,
        suggestion: rule.rewrite(trimmed),
      };
    }
  }

  // Method-specific check: First-Click UI Label Leakage (directive instead of user goal)
  if (method === 'First-Click Test') {
    const uiDirectiveMatch = trimmed.match(
      /\b(click(?:\s+on)?\s+the\s+["'“]?[a-z0-9\s-]{2,28}["'”]?\s+(?:button|link|tab|icon|menu))\b/i
    );
    if (uiDirectiveMatch) {
      return {
        status: 'biased',
        score: 48,
        category: 'First-Click Directive Leakage',
        matchedPhrase: uiDirectiveMatch[0],
        explanation:
          'Naming the exact UI control turns a navigation test into a visual word-search. Describe the participant’s goal instead.',
        suggestion:
          'Where would you click first if you wanted to accomplish this goal on the screen?',
      };
    }
  }

  // Method-specific check: Five-Second deep workflow question
  if (method === 'Five-Second Test') {
    const workflowMatch = trimmed.match(
      /\b(walk me through|step by step|complete the checkout|from start to finish|fill out the form)\b/i
    );
    if (workflowMatch) {
      return {
        status: 'warning',
        score: 68,
        category: 'Five-Second Scope Mismatch',
        matchedPhrase: workflowMatch[0],
        explanation:
          'Five-second tests measure immediate first impressions and recall after a brief flash—not multi-step task completion.',
        suggestion: 'Based on what you just saw, what is the main purpose of this screen and what stood out first?',
      };
    }
  }

  // Double-barrelled question check (multiple '?' or dual evaluative clauses)
  const questionMarkCount = (trimmed.match(/\?/g) || []).length;
  const doubleBarrelMatch =
    questionMarkCount >= 2
      ? trimmed.split('?')[0] + '?'
      : trimmed.match(
          /\b(?:how|what)\s+[^?.,]{4,40}\s+and\s+(?:how|what|why|whether|did|do|was|were)\b/i
        )?.[0];
  if (doubleBarrelMatch) {
    return {
      status: 'warning',
      score: 72,
      category: 'Double-Barrelled Question',
      matchedPhrase: doubleBarrelMatch.slice(0, 60),
      explanation:
        'Combining two separate questions into one prompt makes answers ambiguous. Split this into two separate questions using "+ Add Question".',
      suggestion: trimmed.includes('?')
        ? `${trimmed.split('?')[0].trim()}?`
        : trimmed.split(/\s+and\s+/i)[0].trim().replace(/[.,;]?$/, '?'),
    };
  }

  // Check for closed yes/no opener
  if (/^(do|did|is|are|was|were|can|could)\s+you\b/i.test(trimmed)) {
    return {
      status: 'warning',
      score: 74,
      category: 'Closed Yes/No Framing',
      matchedPhrase: trimmed.split(' ').slice(0, 2).join(' '),
      explanation:
        'Closed questions invite one-word answers. Open with "How", "What", or "Walk me through" to uncover behavioural context.',
      suggestion: `Walk me through what happened when you tried to ${trimmed
        .replace(/^(do|did|is|are|was|were|can|could)\s+you\s+/i, '')
        .replace(/\?$/, '')}.`,
    };
  }

  return {
    status: 'neutral',
    score: 96,
    category: 'Neutral & Open-Ended',
    explanation:
      'No leading language, emotional priming, or hypothetical framing detected. Ready for participant sessions.',
  };
}
