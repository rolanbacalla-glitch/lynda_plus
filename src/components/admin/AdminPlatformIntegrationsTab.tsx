import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Plug,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  createMcpServer,
  deleteApiKey,
  deleteMcpServer,
  fetchSystemIntegrationStatus,
  generateWorkspaceApiKey,
  revokeApiKey,
  toggleMcpServerStatus,
  type ApiKeyRecord,
  type McpAuthMode,
  type McpServerRecord,
  type McpTransport,
  type SystemIntegrationStatus,
} from '../../services/adminService';
import type { PendingAdminDelete } from './AdminUsersWorkgroupsTab';

interface AdminPlatformIntegrationsTabProps {
  apiKeys: ApiKeyRecord[];
  mcpServers: McpServerRecord[];
  currentAdminEmail: string;
  isCloudSynced: boolean;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onRequestDelete: (req: PendingAdminDelete) => void;
}

const AVAILABLE_API_SCOPES = [
  'studies:read',
  'studies:write',
  'insights:read',
  'sessions:read',
  'billing:read',
  'mcp:invoke',
] as const;

const AVAILABLE_MCP_CAPABILITIES = [
  'tools',
  'resources',
  'prompts',
  'studies-context',
  'insights-search',
  'transcript-redaction',
] as const;

const AdminPlatformIntegrationsTab: React.FC<AdminPlatformIntegrationsTabProps> = ({
  apiKeys,
  mcpServers,
  currentAdminEmail,
  isCloudSynced,
  onNotice,
  onError,
  onRequestDelete,
}) => {
  // Server platform status
  const [systemStatus, setSystemStatus] = useState<SystemIntegrationStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // API key creation
  const [keyLabel, setKeyLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    'studies:read',
    'insights:read',
    'mcp:invoke',
  ]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; rawKey: string } | null>(
    null
  );
  const [copiedSecret, setCopiedSecret] = useState(false);

  // MCP server creation
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpTransport, setMcpTransport] = useState<McpTransport>('streamable-http');
  const [mcpAuthMode, setMcpAuthMode] = useState<McpAuthMode>('Bearer');
  const [mcpCaps, setMcpCaps] = useState<string[]>(['tools', 'resources']);
  const [mcpNotes, setMcpNotes] = useState('');
  const [creatingMcp, setCreatingMcp] = useState(false);
  const [copiedMcpJson, setCopiedMcpJson] = useState(false);

  const loadSystemStatus = async () => {
    if (!isCloudSynced) {
      onError('Sign in with an administrator account to inspect live server integration status.');
      return;
    }
    setLoadingStatus(true);
    try {
      const data = await fetchSystemIntegrationStatus();
      setSystemStatus(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to fetch server integration status.');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    if (!isCloudSynced) return;
    let active = true;
    fetchSystemIntegrationStatus()
      .then((data) => {
        if (active) setSystemStatus(data);
      })
      .catch(() => {
        // Silently defer to manual refresh button if unavailable
      });
    return () => {
      active = false;
    };
  }, [isCloudSynced]);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const toggleCap = (cap: string) => {
    setMcpCaps((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
    );
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to generate API keys.');
      return;
    }
    setCreatingKey(true);
    try {
      const created = await generateWorkspaceApiKey({
        label: keyLabel,
        scopes: selectedScopes,
        createdBy: currentAdminEmail,
      });
      setRevealedSecret({ label: keyLabel.trim(), rawKey: created.rawKey });
      setKeyLabel('');
      onNotice(
        `API key "${created.keyPrefix}…" generated. Copy the secret now — only a SHA-256 hash is stored.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to generate API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleCreateMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to register MCP servers.');
      return;
    }
    setCreatingMcp(true);
    try {
      await createMcpServer({
        name: mcpName,
        endpointUrl: mcpUrl,
        transport: mcpTransport,
        authMode: mcpAuthMode,
        capabilities: mcpCaps,
        notes: mcpNotes,
        createdBy: currentAdminEmail,
      });
      setMcpName('');
      setMcpUrl('');
      setMcpNotes('');
      onNotice('MCP server endpoint registered.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to register MCP server.');
    } finally {
      setCreatingMcp(false);
    }
  };

  const mcpClientConfigJson = useMemo(() => {
    const activeServers = mcpServers.filter((s) => s.status === 'Active');
    const entries: Record<string, unknown> = {};
    for (const s of activeServers) {
      const slug = s.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || s.id;
      entries[slug] = {
        url: s.endpointUrl,
        transport: s.transport,
        ...(s.authMode === 'Bearer'
          ? { headers: { Authorization: 'Bearer ${LYNDAPLUS_API_KEY}' } }
          : s.authMode === 'API Key'
          ? { headers: { 'X-API-Key': '${LYNDAPLUS_API_KEY}' } }
          : {}),
      };
    }
    return JSON.stringify({ mcpServers: entries }, null, 2);
  }, [mcpServers]);

  const handleCopySecret = () => {
    if (!revealedSecret) return;
    navigator.clipboard.writeText(revealedSecret.rawKey).catch(() => {});
    setCopiedSecret(true);
    window.setTimeout(() => setCopiedSecret(false), 1800);
  };

  const handleCopyMcpConfig = () => {
    navigator.clipboard.writeText(mcpClientConfigJson).catch(() => {});
    setCopiedMcpJson(true);
    window.setTimeout(() => setCopiedMcpJson(false), 1800);
  };

  return (
    <div className="space-y-8">
      {/* 1. Platform Integrations Health */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Plug className="w-4 h-4 text-[var(--sys-primary)]" />
              Global Integrations &amp; Server Runtime Status
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Live server-side configuration flags (no secrets are ever exposed to the browser) plus
              direct access to workspace connector consoles.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingStatus}
            onClick={() => void loadSystemStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Refresh Health</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {[
            {
              label:
                systemStatus?.activeAiProvider === 'ollama'
                  ? `Ollama (${systemStatus.ollamaModel || 'gemma4:12b'})`
                  : 'AI Research Engine',
              ready:
                (systemStatus?.activeAiProvider === 'ollama' && Boolean(systemStatus.ollamaConfigured)) ||
                Boolean(systemStatus?.geminiConfigured),
              detail:
                systemStatus?.activeAiProvider === 'ollama'
                  ? systemStatus.geminiConfigured
                    ? 'Local Ollama active · Gemini media fallback ready'
                    : 'Local Ollama active (bias audit, synthesis, dry-run)'
                  : 'Audio/video synthesis, bias audit, insights',
            },
            {
              label: 'Stripe Checkout & Portal',
              ready: systemStatus?.stripeConfigured ?? false,
              badgeText: systemStatus?.stripeConfigured
                ? 'Configured'
                : systemStatus?.stripeStatusReason === 'key_id_not_secret'
                  ? 'Key ID (need sk_…)'
                  : systemStatus?.stripeStatusReason === 'publishable_key'
                    ? 'Public Key (need sk_…)'
                    : systemStatus?.stripeStatusReason === 'invalid_format'
                      ? 'Invalid Key'
                      : 'Not Set',
              detail:
                systemStatus?.stripeStatusReason === 'key_id_not_secret'
                  ? 'Replace mk_… key ID in Secrets with sk_test_… / sk_live_…'
                  : 'Live credit packs & billing verification',
            },
            {
              label: 'Stripe Webhooks',
              ready: systemStatus?.stripeWebhookConfigured ?? false,
              detail: 'Signed webhook reconciliation secret',
            },
            {
              label: 'Figma Prototype API',
              ready: systemStatus?.figmaConfigured ?? false,
              detail: 'Server token for private prototype frames',
            },
            {
              label: 'Verification Mailer',
              ready: systemStatus?.emailDeliveryConfigured ?? false,
              detail: 'HTML Verify Email Address link delivery',
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sys-on-surface)]">
                  {item.label}
                </span>
                <span
                  className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                    item.ready
                      ? 'text-[var(--sys-success-fg)]'
                      : 'text-[var(--sys-on-surface-tertiary)]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {systemStatus ? (item.ready ? 'Configured' : item.badgeText || 'Not Set') : 'Checking…'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--sys-on-surface-secondary)]">{item.detail}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--sys-outline-variant)] text-xs">
          <span className="text-[var(--sys-on-surface-tertiary)]">
            Runtime:{' '}
            <strong className="text-[var(--sys-on-surface)] font-mono">
              {systemStatus?.environment ?? '—'}
            </strong>{' '}
            · Firestore Region:{' '}
            <strong className="text-[var(--sys-on-surface)] font-mono">
              {systemStatus?.firestoreRegion ?? 'europe-west2'}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/dashboard/integrations"
              className="inline-flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline"
            >
              <span>Integrations Hub (Linear, Jira, Slack, Prolific)</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/dashboard/drive"
              className="inline-flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline"
            >
              <span>Google Drive Vault</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/dashboard/settings/team"
              className="inline-flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline"
            >
              <span>Team &amp; Billing Settings</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Workspace API Keys */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--sys-primary)]" />
              Issue Scoped API Key
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Keys are generated locally using Web Crypto and stored in Firestore strictly as a
              prefix plus SHA-256 hash.
            </p>
          </div>

          <form onSubmit={handleGenerateKey} className="space-y-4">
            <div className="space-y-1">
              <label
                htmlFor="api-key-label"
                className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
              >
                Key Label
              </label>
              <input
                id="api-key-label"
                type="text"
                required
                value={keyLabel}
                onChange={(e) => setKeyLabel(e.target.value)}
                placeholder="e.g. CI Insights Sync or Claude MCP Bridge"
                className="w-full px-3 py-2 text-xs sys-input"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--sys-on-surface-secondary)]">
                Authorised Scopes
              </p>
              <div className="grid grid-cols-2 gap-2">
                {AVAILABLE_API_SCOPES.map((scope) => (
                  <label
                    key={scope}
                    className="flex items-center gap-2 text-xs font-mono text-[var(--sys-on-surface)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedScopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                    />
                    <span>{scope}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingKey || !keyLabel.trim() || selectedScopes.length === 0}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingKey ? 'Generating Key…' : 'Generate API Key'}</span>
            </button>
          </form>

          {revealedSecret && (
            <div
              role="status"
              className="rounded-[var(--sys-radius-md)] bg-[var(--sys-warning-bg)] border border-[var(--sys-warning-fg)]/30 p-4 space-y-2.5"
            >
              <div className="flex items-start gap-2 text-xs text-[var(--sys-warning-fg)]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Copy your new API key now ({revealedSecret.label})</p>
                  <p className="opacity-90 mt-0.5">
                    For security, this secret will never be displayed again after you dismiss this box.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[11px] font-mono bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] px-2.5 py-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] overflow-x-auto">
                  {revealedSecret.rawKey}
                </code>
                <button
                  type="button"
                  onClick={handleCopySecret}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs sys-btn-primary shrink-0 cursor-pointer"
                >
                  {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setRevealedSecret(null)}
                className="text-[11px] font-semibold text-[var(--sys-on-surface-secondary)] hover:underline cursor-pointer"
              >
                I&apos;ve stored this key safely — dismiss
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-6 border-b border-[var(--sys-outline-variant)]">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
              Workspace API Keys ({apiKeys.length})
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Revoke compromised keys immediately or remove expired entries.
            </p>
          </div>
          <div className="divide-y divide-[var(--sys-outline-variant)]">
            {apiKeys.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--sys-on-surface-secondary)]">
                No API keys issued yet. Generate a scoped key on the left for automation or MCP clients.
              </div>
            ) : (
              apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-[var(--sys-on-surface)]">{k.label}</p>
                      <span
                        className={`text-[11px] font-semibold ${
                          k.status === 'Active'
                            ? 'text-[var(--sys-success-fg)]'
                            : 'text-[var(--sys-danger-fg)]'
                        }`}
                      >
                        · {k.status}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-[var(--sys-on-surface-secondary)]">
                      {k.keyPrefix}•••••••••••••••• · SHA-256: {k.keyHash.slice(0, 12)}…
                    </p>
                    <p className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)]">
                      Scopes: {k.scopes.join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {k.status === 'Active' && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            label: `Revoke API key "${k.label}"`,
                            description:
                              'Marks this key as Revoked immediately. Any integrations, CI pipelines, or MCP clients using it will stop authenticating.',
                            severity: 'danger',
                            confirmLabel: 'Revoke API Key',
                            impactDetails: [
                              `Key Prefix: ${k.keyPrefix}••••`,
                              `Scopes: ${k.scopes.join(', ')}`,
                            ],
                            onConfirm: async () => {
                              await revokeApiKey(k.id);
                              onNotice(`API key "${k.label}" revoked.`);
                            },
                          })
                        }
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onRequestDelete({
                          label: `Delete API key "${k.label}"`,
                          description:
                            'Permanently removes this API key record from Firestore. This cannot be undone.',
                          severity: 'danger',
                          confirmLabel: 'Delete API Key',
                          impactDetails: [
                            `Key Prefix: ${k.keyPrefix}••••`,
                            `Status: ${k.status}`,
                          ],
                          onConfirm: async () => {
                            await deleteApiKey(k.id);
                            onNotice(`Deleted API key "${k.label}".`);
                          },
                        })
                      }
                      className="p-1.5 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                      aria-label={`Delete API key ${k.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 3. MCP (Model Context Protocol) Server Registry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--sys-primary)]" />
              Register MCP Server
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Connect approved Model Context Protocol servers over public HTTPS for agentic research
              workflows, CRM enrichment, or design system lookups.
            </p>
          </div>

          <form onSubmit={handleCreateMcp} className="space-y-3">
            <input
              type="text"
              required
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
              placeholder="Server name (e.g. LyndaPlus Insights MCP)"
              className="w-full px-3 py-2 text-xs sys-input"
            />
            <input
              type="url"
              required
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              placeholder="https://mcp.example.com/v1"
              className="w-full px-3 py-2 text-xs font-mono sys-input"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={mcpTransport}
                onChange={(e) => setMcpTransport(e.target.value as McpTransport)}
                aria-label="MCP Transport"
                className="px-2.5 py-2 text-xs sys-input"
              >
                <option value="streamable-http">streamable-http</option>
                <option value="sse">sse</option>
              </select>
              <select
                value={mcpAuthMode}
                onChange={(e) => setMcpAuthMode(e.target.value as McpAuthMode)}
                aria-label="MCP Auth Mode"
                className="px-2.5 py-2 text-xs sys-input"
              >
                <option value="Bearer">Bearer Token</option>
                <option value="API Key">X-API-Key Header</option>
                <option value="None">No Auth</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--sys-on-surface-secondary)]">
                Capabilities
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {AVAILABLE_MCP_CAPABILITIES.map((cap) => (
                  <label
                    key={cap}
                    className="flex items-center gap-2 text-xs font-mono text-[var(--sys-on-surface)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={mcpCaps.includes(cap)}
                      onChange={() => toggleCap(cap)}
                    />
                    <span>{cap}</span>
                  </label>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={mcpNotes}
              onChange={(e) => setMcpNotes(e.target.value)}
              placeholder="Governance notes or allowed tool scope (optional)"
              className="w-full px-3 py-2 text-xs sys-input"
            />

            <button
              type="submit"
              disabled={creatingMcp || !mcpName.trim() || !mcpUrl.trim() || mcpCaps.length === 0}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingMcp ? 'Registering Server…' : 'Register MCP Endpoint'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
            <div className="p-6 border-b border-[var(--sys-outline-variant)]">
              <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
                <Server className="w-4 h-4 text-[var(--sys-primary)]" />
                Registered MCP Servers ({mcpServers.length})
              </h2>
              <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
                Approve, pause, or remove external Model Context Protocol endpoints.
              </p>
            </div>
            <div className="divide-y divide-[var(--sys-outline-variant)]">
              {mcpServers.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--sys-on-surface-secondary)]">
                  No MCP servers registered yet. Add an HTTPS MCP server on the left to generate a
                  client configuration snippet.
                </div>
              ) : (
                mcpServers.map((srv) => (
                  <div
                    key={srv.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                          {srv.name}
                        </p>
                        <span
                          className={`text-[11px] font-semibold ${
                            srv.status === 'Active'
                              ? 'text-[var(--sys-success-fg)]'
                              : 'text-[var(--sys-on-surface-tertiary)]'
                          }`}
                        >
                          · {srv.status}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[var(--sys-on-surface-secondary)] break-all">
                        {srv.endpointUrl}
                      </p>
                      <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                        {srv.transport} · Auth: {srv.authMode} · Capabilities:{' '}
                        {srv.capabilities.join(', ')}
                      </p>
                      {srv.notes && (
                        <p className="text-xs text-[var(--sys-on-surface-secondary)]">{srv.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const next = srv.status === 'Active' ? 'Paused' : 'Active';
                          onRequestDelete({
                            label: `${next === 'Paused' ? 'Pause' : 'Activate'} MCP server "${srv.name}"`,
                            description:
                              next === 'Paused'
                                ? 'Pausing this MCP server removes it from the generated active client configuration until reactivated.'
                                : 'Activating this MCP server exposes it in the workspace active client configuration.',
                            severity: 'warning',
                            confirmLabel:
                              next === 'Paused' ? 'Pause MCP Server' : 'Activate MCP Server',
                            impactDetails: [
                              `Endpoint: ${srv.endpointUrl}`,
                              `Status: ${srv.status} → ${next}`,
                            ],
                            onConfirm: async () => {
                              await toggleMcpServerStatus(srv.id, next);
                              onNotice(`MCP server "${srv.name}" set to ${next}.`);
                            },
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {srv.status === 'Active' ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            label: `Remove MCP server "${srv.name}"`,
                            description:
                              'Permanently deletes this MCP server entry from the workspace registry.',
                            severity: 'danger',
                            confirmLabel: 'Remove MCP Server',
                            impactDetails: [
                              `Endpoint: ${srv.endpointUrl}`,
                              `Transport: ${srv.transport} · Auth: ${srv.authMode}`,
                            ],
                            onConfirm: async () => {
                              await deleteMcpServer(srv.id);
                              onNotice(`Removed MCP server "${srv.name}".`);
                            },
                          })
                        }
                        className="p-1.5 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                        aria-label={`Delete MCP server ${srv.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Copyable MCP Client JSON Snippet */}
          <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--sys-on-surface)]">
                  MCP Client Configuration (Claude Desktop / Cursor)
                </h3>
                <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                  Auto-generated from all Active MCP endpoints above. Replace{' '}
                  <code className="font-mono">$&#123;LYNDAPLUS_API_KEY&#125;</code> with a scoped
                  key.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyMcpConfig}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary shrink-0 cursor-pointer"
              >
                {copiedMcpJson ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedMcpJson ? 'Copied JSON' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-[11px] font-mono text-[var(--sys-on-surface)] overflow-x-auto">
              {mcpClientConfigJson}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
};

export default AdminPlatformIntegrationsTab;
