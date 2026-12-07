import type { InsightItem } from '../data/mockData';

export interface IntegrationConfig {
  linearApiKey: string;
  linearTeamId: string;
  jiraBaseUrl: string;
  jiraEmail: string;
  jiraApiToken: string;
  jiraProjectKey: string;
}

const STORAGE_KEY = 'lynda_integrations_v1';

const DEFAULT_CONFIG: IntegrationConfig = {
  linearApiKey: '',
  linearTeamId: '',
  jiraBaseUrl: '',
  jiraEmail: '',
  jiraApiToken: '',
  jiraProjectKey: '',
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
  simulated?: boolean;
  issueKey?: string;
  issueUrl?: string;
  message: string;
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
      simulated: true,
      message: 'Demo Preview: Sign in with Google and connect Linear in Team Settings to create issues.',
    };
  }

  if (!config.linearApiKey || !config.linearTeamId) {
    return {
      ok: true,
      simulated: true,
      issueKey: `LIN-${Math.floor(100 + Math.random() * 900)}`,
      message: 'Simulated Linear issue created (configure Linear API key & Team ID in Team Settings for live sync).',
    };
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

  const res = await fetch('https://api.linear.app/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: config.linearApiKey,
    },
    body: JSON.stringify({
      query: mutation,
      variables: {
        input: {
          teamId: config.linearTeamId,
          title: `[UX ${insight.severity}] ${insight.title}`,
          description: `${insight.description}\n\n**Evidence Clip:** ${clipUrl}`,
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Linear API error (${res.status})`);
  }

  const json = (await res.json()) as {
    data?: { issueCreate?: { success: boolean; issue?: { identifier: string; url: string } } };
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length) {
    throw new Error(json.errors[0].message);
  }

  const issue = json.data?.issueCreate?.issue;
  return {
    ok: Boolean(json.data?.issueCreate?.success),
    issueKey: issue?.identifier,
    issueUrl: issue?.url,
    message: issue?.identifier ? `Created Linear issue ${issue.identifier}` : 'Created Linear issue',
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
      simulated: true,
      message: 'Demo Preview: Sign in with Google and connect Jira in Team Settings to create issues.',
    };
  }

  if (!config.jiraBaseUrl || !config.jiraEmail || !config.jiraApiToken || !config.jiraProjectKey) {
    return {
      ok: true,
      simulated: true,
      issueKey: `UX-${Math.floor(100 + Math.random() * 900)}`,
      message: 'Simulated Jira issue created (configure Jira credentials in Team Settings for live sync).',
    };
  }

  const baseUrl = config.jiraBaseUrl.replace(/\/+$/, '');
  const auth = btoa(`${config.jiraEmail}:${config.jiraApiToken}`);

  const res = await fetch(`${baseUrl}/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      fields: {
        project: { key: config.jiraProjectKey },
        summary: `[UX ${insight.severity}] ${insight.title}`,
        issuetype: { name: 'Task' },
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: insight.description }],
            },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: `Evidence Clip: ${clipUrl}` }],
            },
          ],
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Jira API error (${res.status})`);
  }

  const json = (await res.json()) as { key?: string };
  return {
    ok: true,
    issueKey: json.key,
    issueUrl: json.key ? `${baseUrl}/browse/${json.key}` : undefined,
    message: json.key ? `Created Jira issue ${json.key}` : 'Created Jira issue',
  };
}
