import type {
  AgyLoginResponse,
  AgyModelsResponse,
  CodePeekFileResponse,
  CodePeekGitResponse,
  ConversationTone,
  CopilotDeviceFlowPollResponse,
  CopilotDeviceFlowStartResponse,
  CopilotModelsResponse,
  DirectoryBrowseResponse,
  ExplanationStyle,
  HandbookExportFormat,
  HandbookExportResponse,
  HealthInfo,
  KnowledgeBaseStatus,
  KnowledgeGraphResponse,
  OnboardingStage,
  ProviderSelection,
  PublicSettings,
  SSEEvent,
  ScanSSEEvent,
  SessionPublicState,
  SessionsListResponse,
  TestConnectionPayload,
  TestConnectionResult,
  UpdateSettingsPayload,
  UserLevel,
} from '../../shared/types';

interface JsonFetchResult<T> {
  res: Response;
  data: T | null;
}

/**
 * Safely parses JSON HTTP responses without throwing opaque `SyntaxError`s
 * when a proxy or gateway returns an HTML error page (e.g. 502 Bad Gateway).
 */
export async function fetchJsonSafe<T>(
  input: string,
  init?: RequestInit
): Promise<JsonFetchResult<T>> {
  const res = await fetch(input, init);
  const text = await res.text();
  if (!text.trim()) {
    return { res, data: null };
  }
  try {
    return { res, data: JSON.parse(text) as T };
  } catch {
    return { res, data: null };
  }
}

function extractHttpError(
  data: { error?: string } | null,
  status: number,
  fallback: string
): string {
  return data?.error || `${fallback} (${status})`;
}

/**
 * Shared SSE frame reader used by both `streamSessionInit` and `streamChatTurn`.
 */
export async function consumeSseStream<TEvent>(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: TEvent) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchFrame = (rawFrame: string) => {
    const dataLines = rawFrame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());

    if (dataLines.length === 0) return;
    const payload = dataLines.join('\n');
    try {
      const parsed = JSON.parse(payload) as TEvent;
      onEvent(parsed);
    } catch {
      // Ignore malformed partial frame
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        dispatchFrame(frame);
      }
    }

    buffer += decoder.decode().replace(/\r\n/g, '\n');
    if (buffer.trim()) {
      for (const frame of buffer.split('\n\n')) {
        dispatchFrame(frame);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function fetchHealth(): Promise<HealthInfo> {
  const { res, data } = await fetchJsonSafe<HealthInfo & { error?: string }>('/api/health');
  if (!res.ok || !data) {
    throw new Error(extractHttpError(data, res.status, 'Health check failed'));
  }
  return data;
}

export async function fetchSettings(): Promise<PublicSettings> {
  const { res, data } = await fetchJsonSafe<{ settings?: PublicSettings; error?: string }>(
    '/api/settings'
  );
  if (!res.ok || !data?.settings) {
    throw new Error(extractHttpError(data, res.status, 'Failed to load settings'));
  }
  return data.settings;
}

export async function saveSettings(
  payload: UpdateSettingsPayload
): Promise<{ settings: PublicSettings; health: HealthInfo }> {
  const { res, data } = await fetchJsonSafe<{
    settings?: PublicSettings;
    health?: HealthInfo;
    error?: string;
  }>('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !data?.settings || !data.health) {
    throw new Error(extractHttpError(data, res.status, 'Failed to save settings'));
  }
  return { settings: data.settings, health: data.health };
}

export async function testProviderConnection(
  payload: TestConnectionPayload
): Promise<TestConnectionResult> {
  const { res, data } = await fetchJsonSafe<Partial<TestConnectionResult> & { error?: string }>(
    '/api/settings/test',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok || !data) {
    throw new Error(extractHttpError(data, res.status, 'Connection test failed'));
  }
  return {
    ok: Boolean(data.ok),
    provider: data.provider ?? payload.provider,
    model: data.model ?? payload.model ?? '',
    latencyMs: data.latencyMs ?? 0,
    message: data.message ?? (data.ok ? 'Connected.' : 'Connection failed.'),
  };
}

export async function fetchAgyModels(refresh = false): Promise<AgyModelsResponse> {
  const query = refresh ? '?refresh=true' : '';
  const { res, data } = await fetchJsonSafe<Partial<AgyModelsResponse> & { error?: string }>(
    `/api/settings/agy/models${query}`
  );
  if (!res.ok || !Array.isArray(data?.models)) {
    throw new Error(extractHttpError(data, res.status, 'Failed to load agy models'));
  }
  return {
    models: data.models,
    source: data.source === 'live' ? 'live' : 'presets',
    installed: Boolean(data.installed),
    authenticated: Boolean(data.authenticated),
    error: data.error,
  };
}

export async function startAgyLogin(): Promise<AgyLoginResponse> {
  const { res, data } = await fetchJsonSafe<Partial<AgyLoginResponse> & { error?: string }>(
    '/api/settings/agy/login',
    { method: 'POST' }
  );
  if (!res.ok || !data?.status) {
    throw new Error(extractHttpError(data, res.status, 'Failed to start agy sign-in'));
  }
  return {
    status: data.status,
    message: data.message ?? 'Antigravity sign-in initiated.',
    verificationUrl: data.verificationUrl,
  };
}

export async function fetchCopilotModels(
  refresh = false,
  domain?: string
): Promise<CopilotModelsResponse> {
  const params = new URLSearchParams();
  if (refresh) params.set('refresh', 'true');
  if (domain?.trim()) params.set('domain', domain.trim());
  const query = params.toString();
  const { res, data } = await fetchJsonSafe<Partial<CopilotModelsResponse> & { error?: string }>(
    `/api/settings/copilot/models${query ? `?${query}` : ''}`
  );
  if (!res.ok || !Array.isArray(data?.models)) {
    throw new Error(extractHttpError(data, res.status, 'Failed to load Copilot models'));
  }
  return {
    models: data.models,
    source: data.source === 'live' ? 'live' : 'presets',
    error: data.error,
  };
}

export async function startCopilotDeviceFlow(
  domain?: string
): Promise<CopilotDeviceFlowStartResponse> {
  const { res, data } = await fetchJsonSafe<
    Partial<CopilotDeviceFlowStartResponse> & { error?: string }
  >('/api/settings/copilot/device/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain: domain?.trim() || undefined }),
  });
  if (!res.ok || !data?.deviceCode || !data.userCode || !data.verificationUri) {
    throw new Error(extractHttpError(data, res.status, 'Failed to start GitHub Copilot sign-in'));
  }
  return data as CopilotDeviceFlowStartResponse;
}

export async function pollCopilotDeviceFlow(
  deviceCode: string,
  domain?: string
): Promise<CopilotDeviceFlowPollResponse> {
  const { res, data } = await fetchJsonSafe<
    Partial<CopilotDeviceFlowPollResponse> & { error?: string }
  >('/api/settings/copilot/device/poll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceCode, domain: domain?.trim() || undefined }),
  });
  if (!res.ok || !data?.status) {
    throw new Error(extractHttpError(data, res.status, 'Device sign-in check failed'));
  }
  return data as CopilotDeviceFlowPollResponse;
}

export async function browseDirectory(
  options?: {
    path?: string;
    showHidden?: boolean;
    fallback?: boolean;
  },
  signal?: AbortSignal
): Promise<DirectoryBrowseResponse> {
  const params = new URLSearchParams();
  if (options?.path) params.set('path', options.path);
  if (options?.showHidden) params.set('showHidden', 'true');
  if (options?.fallback) params.set('fallback', 'true');

  const query = params.toString();
  const { res, data } = await fetchJsonSafe<
    Partial<DirectoryBrowseResponse> & { error?: string }
  >(`/api/fs/browse${query ? `?${query}` : ''}`, { signal });

  if (!res.ok || !data?.currentPath) {
    throw new Error(extractHttpError(data, res.status, 'Failed to browse directory'));
  }
  return data as DirectoryBrowseResponse;
}

export async function fetchSessionsList(repoPath?: string): Promise<SessionsListResponse> {
  const params = new URLSearchParams();
  if (repoPath) params.set('repoPath', repoPath);
  const query = params.toString();
  const { res, data } = await fetchJsonSafe<Partial<SessionsListResponse> & { error?: string }>(
    `/api/sessions${query ? `?${query}` : ''}`
  );
  if (!res.ok || !data) {
    throw new Error(extractHttpError(data, res.status, 'Failed to load sessions'));
  }
  return {
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    repoProgress: Array.isArray(data.repoProgress) ? data.repoProgress : [],
  };
}

export async function fetchSession(sessionId: string): Promise<SessionPublicState> {
  const { res, data } = await fetchJsonSafe<{ session?: SessionPublicState; error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}`
  );
  if (!res.ok || !data?.session) {
    throw new Error(extractHttpError(data, res.status, 'Session not found'));
  }
  return data.session;
}

export async function deleteSessionById(sessionId: string): Promise<SessionsListResponse> {
  const { res, data } = await fetchJsonSafe<Partial<SessionsListResponse> & { error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok || !data) {
    throw new Error(extractHttpError(data, res.status, 'Failed to delete session'));
  }
  return {
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    repoProgress: Array.isArray(data.repoProgress) ? data.repoProgress : [],
  };
}

export interface CreateSessionOptions {
  startFresh?: boolean;
  tone?: ConversationTone;
}

export async function createSession(
  repoPath: string,
  provider?: ProviderSelection,
  options?: CreateSessionOptions
): Promise<SessionPublicState> {
  const { res, data } = await fetchJsonSafe<{ session?: SessionPublicState; error?: string }>(
    '/api/sessions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoPath,
        provider,
        startFresh: options?.startFresh,
        tone: options?.tone,
      }),
    }
  );
  if (!res.ok || !data?.session) {
    throw new Error(extractHttpError(data, res.status, 'Failed to start session'));
  }
  return data.session;
}

export async function streamSessionInit(
  repoPath: string,
  onEvent: (event: ScanSSEEvent) => void,
  provider?: ProviderSelection,
  options?: CreateSessionOptions,
  signal?: AbortSignal
): Promise<SessionPublicState> {
  const res = await fetch('/api/sessions/stream-init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repoPath,
      provider,
      startFresh: options?.startFresh,
      tone: options?.tone,
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    let errText = `Failed to initialize repository session (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // Non-JSON error body
    }
    throw new Error(errText);
  }

  let completedSession: SessionPublicState | null = null;
  let streamError: string | null = null;

  await consumeSseStream<ScanSSEEvent>(res.body, (parsed) => {
    onEvent(parsed);
    if (parsed.type === 'scan-complete') {
      completedSession = parsed.session;
    } else if (parsed.type === 'scan-error') {
      streamError = parsed.error;
    }
  });

  if (streamError) {
    throw new Error(streamError);
  }
  if (!completedSession) {
    return createSession(repoPath, provider, options);
  }
  return completedSession;
}

export async function checkSessionKnowledgeStatus(
  sessionId: string,
  autoRefresh = true
): Promise<{
  session: SessionPublicState;
  knowledgeStatus?: KnowledgeBaseStatus;
  refreshed: boolean;
  changedFilesCount: number;
  commitsBehind: number;
}> {
  const { res, data } = await fetchJsonSafe<{
    session?: SessionPublicState;
    knowledgeStatus?: KnowledgeBaseStatus;
    refreshed?: boolean;
    changedFilesCount?: number;
    commitsBehind?: number;
    error?: string;
  }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/knowledge?autoRefresh=${autoRefresh ? 'true' : 'false'}`
  );
  if (!res.ok || !data?.session) {
    throw new Error(extractHttpError(data, res.status, 'Failed to check knowledge status'));
  }
  return {
    session: data.session,
    knowledgeStatus: data.knowledgeStatus,
    refreshed: Boolean(data.refreshed),
    changedFilesCount: data.changedFilesCount ?? 0,
    commitsBehind: data.commitsBehind ?? 0,
  };
}

export async function refreshSessionKnowledge(
  sessionId: string,
  mode: 'full' | 'incremental' = 'full'
): Promise<{
  session: SessionPublicState;
  knowledgeStatus?: KnowledgeBaseStatus;
  refreshed: boolean;
  changedFilesCount: number;
}> {
  const { res, data } = await fetchJsonSafe<{
    session?: SessionPublicState;
    knowledgeStatus?: KnowledgeBaseStatus;
    refreshed?: boolean;
    changedFilesCount?: number;
    error?: string;
  }>(`/api/sessions/${encodeURIComponent(sessionId)}/knowledge/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  if (!res.ok || !data?.session) {
    throw new Error(extractHttpError(data, res.status, 'Failed to refresh knowledge base'));
  }
  return {
    session: data.session,
    knowledgeStatus: data.knowledgeStatus,
    refreshed: Boolean(data.refreshed),
    changedFilesCount: data.changedFilesCount ?? 0,
  };
}

export async function patchSession(
  sessionId: string,
  patch: {
    inferredLevel?: UserLevel;
    explanationStyle?: ExplanationStyle;
    currentStage?: OnboardingStage;
    provider?: ProviderSelection;
    tone?: ConversationTone;
  }
): Promise<SessionPublicState> {
  const { res, data } = await fetchJsonSafe<{ session?: SessionPublicState; error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok || !data?.session) {
    throw new Error(extractHttpError(data, res.status, 'Failed to update session'));
  }
  return data.session;
}

export async function renderD2Diagram(
  source: string
): Promise<{ ok: boolean; svg?: string; error?: string }> {
  const { res, data } = await fetchJsonSafe<{ ok: boolean; svg?: string; error?: string }>(
    '/api/render/d2',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    }
  );
  if (!data) {
    return { ok: false, error: `Failed to render D2 diagram (${res.status})` };
  }
  return data;
}

export async function fetchCodePeekFile(
  sessionId: string,
  options: {
    path: string;
    startLine?: number;
    endLine?: number;
  }
): Promise<CodePeekFileResponse> {
  const params = new URLSearchParams();
  params.set('path', options.path);
  if (options.startLine !== undefined) params.set('startLine', String(options.startLine));
  if (options.endLine !== undefined) params.set('endLine', String(options.endLine));

  const { res, data } = await fetchJsonSafe<Partial<CodePeekFileResponse> & { error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/peek/file?${params.toString()}`
  );
  if (!res.ok || !data?.path) {
    throw new Error(extractHttpError(data, res.status, 'Failed to inspect file'));
  }
  return data as CodePeekFileResponse;
}

export async function fetchCodePeekGit(
  sessionId: string,
  options: {
    subcommand: 'show' | 'blame' | 'log';
    target?: string;
    startLine?: number;
    endLine?: number;
  }
): Promise<CodePeekGitResponse> {
  const params = new URLSearchParams();
  params.set('subcommand', options.subcommand);
  if (options.target) params.set('target', options.target);
  if (options.startLine !== undefined) params.set('startLine', String(options.startLine));
  if (options.endLine !== undefined) params.set('endLine', String(options.endLine));

  const { res, data } = await fetchJsonSafe<Partial<CodePeekGitResponse> & { error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/peek/git?${params.toString()}`
  );
  if (!res.ok || data?.output === undefined) {
    throw new Error(extractHttpError(data, res.status, 'Failed to inspect git history'));
  }
  return data as CodePeekGitResponse;
}

export async function fetchKnowledgeGraph(
  sessionId: string
): Promise<KnowledgeGraphResponse> {
  const { res, data } = await fetchJsonSafe<Partial<KnowledgeGraphResponse> & { error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/knowledge/graph`
  );
  if (!res.ok || !Array.isArray(data?.modules)) {
    throw new Error(extractHttpError(data, res.status, 'Failed to load architecture graph'));
  }
  return data as KnowledgeGraphResponse;
}

export async function exportSessionHandbook(
  sessionId: string,
  format: HandbookExportFormat = 'html'
): Promise<HandbookExportResponse> {
  const params = new URLSearchParams();
  params.set('format', format);
  const { res, data } = await fetchJsonSafe<Partial<HandbookExportResponse> & { error?: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/export?${params.toString()}`
  );
  if (!res.ok || !data?.content || !data.filename) {
    throw new Error(extractHttpError(data, res.status, 'Failed to export onboarding handbook'));
  }
  return data as HandbookExportResponse;
}

export async function streamChatTurn(
  sessionId: string,
  message: string,
  onEvent: (event: SSEEvent) => void,
  provider?: ProviderSelection,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, provider }),
    signal,
  });

  if (!res.ok || !res.body) {
    let errText = `Chat request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // Non-JSON error body
    }
    throw new Error(errText);
  }

  await consumeSseStream<SSEEvent>(res.body, onEvent);
}
