import { auth } from '../firebase';
import type { InsightItem } from '../data/mockData';

async function getIntegrationHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return headers;
}

export interface IntegrationConfig {
  linearApiKey: string;
  linearTeamId: string;
  jiraBaseUrl: string;
  jiraEmail: string;
  jiraApiToken: string;
  jiraProjectKey: string;
  slackWebhookUrl: string;
}

const STORAGE_KEY = 'lynda_integrations_v1';

const DEFAULT_CONFIG: IntegrationConfig = {
  linearApiKey: '',
  linearTeamId: '',
  jiraBaseUrl: '',
  jiraEmail: '',
  jiraApiToken: '',
  jiraProjectKey: '',
  slackWebhookUrl: '',
};

export function getIntegrationConfig(): IntegrationConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    // Purge legacy persistent localStorage entry if present so tokens are not left on disk
    window.localStorage.removeItem(STORAGE_KEY);
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveIntegrationConfig(config: IntegrationConfig, isDemoMode = false): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEY);
  if (isDemoMode) {
    // Do not persist integration credentials during unauthenticated demo previews
    return;
  }
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearIntegrationConfig(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.sessionStorage.removeItem(STORAGE_KEY);
}

export interface ExportResult {
  ok: boolean;
  issueKey?: string;
  issueUrl?: string;
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  teams?: Array<{ id: string; name: string; key: string }>;
}

export async function testLinearConnection(
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ConnectionTestResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google to verify live Linear credentials.',
    };
  }
  if (!config.linearApiKey.trim()) {
    return {
      ok: false,
      message: 'Enter a Linear Personal API Key first.',
    };
  }

  const res = await fetch('/api/integrations/linear', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'test',
      apiKey: config.linearApiKey.trim(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
    teams?: Array<{ id: string; name: string; key: string }>;
  };

  if (!res.ok) {
    return {
      ok: false,
      message: payload.error || `Linear test failed (${res.status}).`,
    };
  }

  return {
    ok: Boolean(payload.ok),
    teams: payload.teams,
    message: payload.message || 'Linear connection verified.',
  };
}

export async function testJiraConnection(
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ConnectionTestResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google to verify live Jira Cloud credentials.',
    };
  }
  if (!config.jiraBaseUrl.trim() || !config.jiraEmail.trim() || !config.jiraApiToken.trim()) {
    return {
      ok: false,
      message: 'Enter your Jira Site URL, Account Email, and API Token first.',
    };
  }

  const res = await fetch('/api/integrations/jira', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'test',
      jiraBaseUrl: config.jiraBaseUrl.trim(),
      jiraEmail: config.jiraEmail.trim(),
      jiraApiToken: config.jiraApiToken.trim(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      message: payload.error || `Jira connection failed (${res.status}).`,
    };
  }

  return {
    ok: Boolean(payload.ok),
    message: payload.message || 'Jira Cloud connection verified.',
  };
}

export async function exportInsightToLinear(
  insight: InsightItem,
  clipUrl: string,
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ExportResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google and connect Linear in Team Settings to create issues.',
    };
  }

  if (!config.linearApiKey.trim() || !config.linearTeamId.trim()) {
    return {
      ok: false,
      message: 'Configure your Linear API key and Team ID in Team Settings to create live issues.',
    };
  }

  const res = await fetch('/api/integrations/linear', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'create',
      apiKey: config.linearApiKey.trim(),
      teamId: config.linearTeamId.trim(),
      title: `[UX ${insight.severity}] ${insight.title}`,
      description: `${insight.description}\n\n**Evidence Clip:** ${clipUrl}`,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    issueKey?: string;
    issueUrl?: string;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `Linear API error (${res.status})`);
  }

  return {
    ok: Boolean(payload.ok),
    issueKey: payload.issueKey,
    issueUrl: payload.issueUrl,
    message: payload.message || 'Created Linear issue',
  };
}

export async function exportInsightToJira(
  insight: InsightItem,
  clipUrl: string,
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ExportResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google and connect Jira in Team Settings to create issues.',
    };
  }

  if (
    !config.jiraBaseUrl.trim() ||
    !config.jiraEmail.trim() ||
    !config.jiraApiToken.trim() ||
    !config.jiraProjectKey.trim()
  ) {
    return {
      ok: false,
      message: 'Configure Jira Site URL, email, token, and project key in Team Settings to create live issues.',
    };
  }

  const res = await fetch('/api/integrations/jira', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'create',
      jiraBaseUrl: config.jiraBaseUrl.trim(),
      jiraEmail: config.jiraEmail.trim(),
      jiraApiToken: config.jiraApiToken.trim(),
      jiraProjectKey: config.jiraProjectKey.trim(),
      summary: `[UX ${insight.severity}] ${insight.title}`,
      description: `${insight.description}\n\nEvidence Clip: ${clipUrl}`,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    issueKey?: string;
    issueUrl?: string;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `Jira API error (${res.status})`);
  }

  return {
    ok: Boolean(payload.ok),
    issueKey: payload.issueKey,
    issueUrl: payload.issueUrl,
    message: payload.message || 'Created Jira issue',
  };
}

export async function testSlackWebhook(
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ConnectionTestResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google to verify Slack incoming webhooks.',
    };
  }
  if (!config.slackWebhookUrl?.trim()) {
    return {
      ok: false,
      message: 'Enter a Slack Incoming Webhook URL first.',
    };
  }

  const res = await fetch('/api/integrations/slack', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'test',
      webhookUrl: config.slackWebhookUrl.trim(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      message: payload.error || `Slack connection failed (${res.status}).`,
    };
  }

  return {
    ok: Boolean(payload.ok),
    message: payload.message || 'Slack webhook verified.',
  };
}

export async function notifySlackInsight(
  insight: InsightItem,
  studyName: string,
  clipUrl: string,
  config = getIntegrationConfig(),
  isDemoMode = false
): Promise<ExportResult> {
  if (isDemoMode) {
    return {
      ok: false,
      message: 'Demo Preview: Sign in with Google and connect Slack in Team Settings to post alerts.',
    };
  }
  if (!config.slackWebhookUrl?.trim()) {
    return {
      ok: false,
      message: 'Configure your Slack Incoming Webhook URL in Team Settings to post alerts.',
    };
  }

  const res = await fetch('/api/integrations/slack', {
    method: 'POST',
    headers: await getIntegrationHeaders(),
    body: JSON.stringify({
      action: 'notify',
      webhookUrl: config.slackWebhookUrl.trim(),
      title: insight.title,
      description: insight.description,
      severity: insight.severity,
      studyName,
      clipUrl,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `Slack error (${res.status})`);
  }

  return {
    ok: Boolean(payload.ok),
    message: payload.message || 'Posted insight to Slack',
  };
}
