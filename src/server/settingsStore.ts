import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isProviderId,
  REAL_PROVIDER_IDS,
  type ProviderId,
  type ProviderPublicConfig,
  type ProviderSelection,
  type PublicSettings,
  type RealProviderId,
  type SecretSource,
  type UpdateSettingsPayload,
} from '../shared/types.js';
import { getAgyReadinessSync, resetAgyCaches } from './agyAuth.js';
import { disposeAllAgyWorkers } from './agyLanguageModel.js';
import { discoverLocalCopilotToken, resetCopilotCaches } from './copilotAuth.js';

export const DEFAULT_MODELS: Record<ProviderId, string> = {
  agy: 'gemini-4-neon-high',
  copilot: 'gpt-4.1',
  google: 'gemini-2.5-flash',
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
  'openai-compatible': 'llama3.2',
  demo: 'local-grounded-demo',
};

export const DEFAULT_GEMINI_IMAGE_MODEL = 'imagen-3.0-generate-002';
export const DEFAULT_OPENAI_IMAGE_MODEL = 'gpt-image-1';

interface StoredProviderEntry {
  model?: string;
  baseUrl?: string;
  apiKey?: string;
}

interface StoredSettingsFile {
  activeProvider?: ProviderId;
  providers?: Partial<Record<Exclude<ProviderId, 'demo'>, StoredProviderEntry>>;
  visuals?: {
    imageGenEnabled?: boolean;
    useActiveModelForVisuals?: boolean;
    geminiImageModel?: string;
    openaiImageModel?: string;
  };
}

const PROVIDER_AUTO_DETECT_PRIORITY: Record<RealProviderId, number> = {
  copilot: 0,
  google: 1,
  openai: 2,
  anthropic: 3,
  'openai-compatible': 4,
  agy: 5,
};

const AUTO_DETECT_PROVIDERS: readonly RealProviderId[] = [...REAL_PROVIDER_IDS].sort(
  (a, b) => PROVIDER_AUTO_DETECT_PRIORITY[a] - PROVIDER_AUTO_DETECT_PRIORITY[b]
);

let cachedPath: string | null = null;
let cachedData: StoredSettingsFile | null = null;

export function getSettingsFilePath(): string {
  const custom = process.env.SCAVENGER_CONFIG_PATH?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  return path.join(os.homedir(), '.scavenger', 'config.json');
}

export function resetSettingsCache(): void {
  cachedPath = null;
  cachedData = null;
  resetCopilotCaches();
  resetAgyCaches();
  disposeAllAgyWorkers();
}

function readStoredSettings(): StoredSettingsFile {
  const filePath = getSettingsFilePath();
  if (cachedData && cachedPath === filePath) {
    return cachedData;
  }

  let parsed: StoredSettingsFile = {};
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const json = JSON.parse(raw) as unknown;
      if (json && typeof json === 'object') {
        parsed = json as StoredSettingsFile;
      }
    }
  } catch {
    parsed = {};
  }

  cachedPath = filePath;
  cachedData = parsed;
  return parsed;
}

function writeStoredSettings(next: StoredSettingsFile): void {
  const filePath = getSettingsFilePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const tmpPath = path.join(dir, `.config.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const serialized = `${JSON.stringify(next, null, 2)}\n`;
  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });

  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Ignore on platforms that do not support POSIX chmod
  }

  fs.renameSync(tmpPath, filePath);

  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on platforms that do not support POSIX chmod
  }

  cachedPath = filePath;
  cachedData = next;
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length >= 12) {
    return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
  }
  if (trimmed.length >= 6) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return '••••••';
}

function getEnvApiKey(provider: Exclude<ProviderId, 'demo'>): string | undefined {
  switch (provider) {
    case 'agy':
      return undefined;
    case 'copilot':
      return (
        process.env.GITHUB_COPILOT_TOKEN ||
        process.env.COPILOT_GITHUB_TOKEN ||
        process.env.GH_COPILOT_TOKEN ||
        ''
      ).trim() || undefined;
    case 'google':
      return (process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim() || undefined;
    case 'openai':
      return (process.env.OPENAI_API_KEY || '').trim() || undefined;
    case 'anthropic':
      return (process.env.ANTHROPIC_API_KEY || '').trim() || undefined;
    case 'openai-compatible':
      return (process.env.OPENAI_COMPATIBLE_API_KEY || '').trim() || undefined;
  }
}

export function getEffectiveCopilotDomain(): { value?: string; source: SecretSource } {
  const stored = readStoredSettings();
  const storedDomain = stored.providers?.copilot?.baseUrl?.trim();
  if (storedDomain) {
    return { value: storedDomain, source: 'settings' };
  }
  const envDomain = (
    process.env.GITHUB_COPILOT_DOMAIN ||
    process.env.GITHUB_ENTERPRISE_URL ||
    ''
  ).trim();
  if (envDomain) {
    return { value: envDomain, source: 'env' };
  }
  const discovered = discoverLocalCopilotToken();
  if (discovered?.domain && discovered.domain !== 'github.com') {
    return { value: discovered.domain, source: 'local' };
  }
  return { value: undefined, source: 'none' };
}

export function getEffectiveApiKey(provider: ProviderId): {
  value?: string;
  source: SecretSource;
  sourceDetail?: string;
} {
  if (provider === 'demo') {
    return { value: undefined, source: 'none' };
  }
  if (provider === 'agy') {
    const agyStatus = getAgyReadinessSync();
    return {
      value: undefined,
      source: agyStatus.ready ? 'local' : 'none',
      sourceDetail: agyStatus.sourceDetail,
    };
  }
  const stored = readStoredSettings();
  const storedKey = stored.providers?.[provider]?.apiKey?.trim();
  if (storedKey) {
    return { value: storedKey, source: 'settings' };
  }
  const envKey = getEnvApiKey(provider);
  if (envKey) {
    return { value: envKey, source: 'env' };
  }
  if (provider === 'copilot') {
    const preferredDomain =
      stored.providers?.copilot?.baseUrl?.trim() ||
      (process.env.GITHUB_COPILOT_DOMAIN || process.env.GITHUB_ENTERPRISE_URL || '').trim() ||
      undefined;
    const discovered = discoverLocalCopilotToken(preferredDomain);
    if (discovered) {
      return {
        value: discovered.token,
        source: 'local',
        sourceDetail: discovered.sourceDetail,
      };
    }
  }
  return { value: undefined, source: 'none' };
}

export function getEffectiveBaseUrl(): { value?: string; source: SecretSource } {
  const stored = readStoredSettings();
  const storedUrl = stored.providers?.['openai-compatible']?.baseUrl?.trim();
  if (storedUrl) {
    return { value: storedUrl, source: 'settings' };
  }
  const envUrl = (process.env.OPENAI_COMPATIBLE_BASE_URL || '').trim();
  if (envUrl) {
    return { value: envUrl, source: 'env' };
  }
  return { value: undefined, source: 'none' };
}

export function getEffectiveModel(provider: ProviderId): string {
  if (provider === 'demo') {
    return DEFAULT_MODELS.demo;
  }
  const stored = readStoredSettings();
  const storedModel = stored.providers?.[provider]?.model?.trim();
  if (storedModel) {
    return storedModel;
  }
  const envProvider = (process.env.LLM_PROVIDER || '').trim().toLowerCase() as ProviderId;
  const envModel = (process.env.LLM_MODEL || '').trim();
  if (envModel && (!envProvider || envProvider === provider)) {
    return envModel;
  }
  return DEFAULT_MODELS[provider];
}

export function getEffectiveConfiguredProviders(): Record<ProviderId, boolean> {
  return {
    agy: getAgyReadinessSync().ready,
    copilot: Boolean(getEffectiveApiKey('copilot').value),
    google: Boolean(getEffectiveApiKey('google').value),
    openai: Boolean(getEffectiveApiKey('openai').value),
    anthropic: Boolean(getEffectiveApiKey('anthropic').value),
    'openai-compatible': Boolean(getEffectiveBaseUrl().value),
    demo: true,
  };
}

export function getEffectiveDefaultProviderSelection(): ProviderSelection {
  const stored = readStoredSettings();
  const configured = getEffectiveConfiguredProviders();

  const resolveProviderBaseUrl = (id: ProviderId): string | undefined => {
    if (id === 'openai-compatible') return getEffectiveBaseUrl().value;
    if (id === 'copilot') return getEffectiveCopilotDomain().value;
    return undefined;
  };

  if (isProviderId(stored.activeProvider)) {
    const active = stored.activeProvider;
    if (active === 'demo' || configured[active]) {
      return {
        provider: active,
        model: getEffectiveModel(active),
        baseUrl: resolveProviderBaseUrl(active),
      };
    }
  }

  const envProvider = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  if (isProviderId(envProvider)) {
    if (envProvider === 'demo' || configured[envProvider]) {
      return {
        provider: envProvider,
        model: getEffectiveModel(envProvider),
        baseUrl: resolveProviderBaseUrl(envProvider),
      };
    }
  }

  for (const candidate of AUTO_DETECT_PROVIDERS) {
    if (configured[candidate]) {
      return {
        provider: candidate,
        model: getEffectiveModel(candidate),
        baseUrl: resolveProviderBaseUrl(candidate),
      };
    }
  }

  return {
    provider: 'demo',
    model: DEFAULT_MODELS.demo,
  };
}

export interface EffectiveVisualSettings {
  imageGenEnabled: boolean;
  useActiveModelForVisuals: boolean;
  geminiImageModel: string;
  openaiImageModel: string;
  geminiApiKey?: string;
  openaiApiKey?: string;
  imageGenAvailable: boolean;
}

export function getEffectiveVisualSettings(): EffectiveVisualSettings {
  const stored = readStoredSettings();

  const imageGenEnabled =
    typeof stored.visuals?.imageGenEnabled === 'boolean'
      ? stored.visuals.imageGenEnabled
      : process.env.IMAGE_GEN_ENABLED !== 'false';

  const useActiveModelForVisuals =
    typeof stored.visuals?.useActiveModelForVisuals === 'boolean'
      ? stored.visuals.useActiveModelForVisuals
      : process.env.VISUAL_USE_ACTIVE_MODEL !== 'false';

  const geminiImageModel =
    stored.visuals?.geminiImageModel?.trim() ||
    process.env.GEMINI_IMAGE_MODEL?.trim() ||
    DEFAULT_GEMINI_IMAGE_MODEL;

  const openaiImageModel =
    stored.visuals?.openaiImageModel?.trim() ||
    process.env.OPENAI_IMAGE_MODEL?.trim() ||
    DEFAULT_OPENAI_IMAGE_MODEL;

  const geminiApiKey = getEffectiveApiKey('google').value;
  const openaiApiKey = getEffectiveApiKey('openai').value;
  const activeSelection = getEffectiveDefaultProviderSelection();
  const hasActiveNonDemoProvider =
    useActiveModelForVisuals && activeSelection.provider !== 'demo';
  const imageGenAvailable =
    imageGenEnabled && Boolean(geminiApiKey || openaiApiKey || hasActiveNonDemoProvider);

  return {
    imageGenEnabled,
    useActiveModelForVisuals,
    geminiImageModel,
    openaiImageModel,
    geminiApiKey,
    openaiApiKey,
    imageGenAvailable,
  };
}

export function getPublicSettings(capabilities: { d2Available: boolean }): PublicSettings {
  const selection = getEffectiveDefaultProviderSelection();
  const configured = getEffectiveConfiguredProviders();
  const visuals = getEffectiveVisualSettings();

  const buildProviderPublic = (id: ProviderId): ProviderPublicConfig => {
    const keyInfo = getEffectiveApiKey(id);
    const baseUrlInfo =
      id === 'openai-compatible'
        ? getEffectiveBaseUrl()
        : id === 'copilot'
          ? getEffectiveCopilotDomain()
          : undefined;
    return {
      provider: id,
      model: getEffectiveModel(id),
      baseUrl: baseUrlInfo?.value,
      hasKey: Boolean(keyInfo.value),
      maskedKey: keyInfo.value ? maskApiKey(keyInfo.value) : undefined,
      keySource: keyInfo.source,
      sourceDetail: keyInfo.sourceDetail,
      ready: configured[id],
    };
  };

  return {
    activeProvider: selection.provider,
    providers: {
      agy: buildProviderPublic('agy'),
      copilot: buildProviderPublic('copilot'),
      google: buildProviderPublic('google'),
      openai: buildProviderPublic('openai'),
      anthropic: buildProviderPublic('anthropic'),
      'openai-compatible': buildProviderPublic('openai-compatible'),
      demo: buildProviderPublic('demo'),
    },
    visuals: {
      imageGenEnabled: visuals.imageGenEnabled,
      useActiveModelForVisuals: visuals.useActiveModelForVisuals,
      geminiImageModel: visuals.geminiImageModel,
      openaiImageModel: visuals.openaiImageModel,
      imageGenAvailable: visuals.imageGenAvailable,
      d2Available: capabilities.d2Available,
    },
    storagePath: getSettingsFilePath(),
  };
}

export function updateStoredSettings(patch: UpdateSettingsPayload): StoredSettingsFile {
  const current = readStoredSettings();
  const next: StoredSettingsFile = {
    activeProvider: current.activeProvider,
    providers: { ...(current.providers ?? {}) },
    visuals: { ...(current.visuals ?? {}) },
  };

  if (isProviderId(patch.activeProvider)) {
    next.activeProvider = patch.activeProvider;
  }

  if (patch.providers) {
    for (const id of REAL_PROVIDER_IDS) {
      const update = patch.providers[id];
      if (!update) continue;

      const existing: StoredProviderEntry = { ...(next.providers?.[id] ?? {}) };

      if (update.model !== undefined) {
        const trimmed = update.model.trim();
        if (trimmed) existing.model = trimmed;
        else delete existing.model;
      }

      if ((id === 'openai-compatible' || id === 'copilot') && update.baseUrl !== undefined) {
        const trimmed = update.baseUrl.trim();
        if (trimmed) existing.baseUrl = trimmed;
        else delete existing.baseUrl;
      }

      // Never store any credentials for agy; authentication stays managed by the local agy CLI
      if (id === 'agy') {
        delete existing.apiKey;
        delete existing.baseUrl;
      } else if (update.clearApiKey) {
        delete existing.apiKey;
      } else if (update.apiKey !== undefined && update.apiKey.trim().length > 0) {
        existing.apiKey = update.apiKey.trim();
      }

      if (Object.keys(existing).length > 0) {
        next.providers![id] = existing;
      } else {
        delete next.providers![id];
      }
    }
  }

  if (patch.visuals) {
    if (typeof patch.visuals.imageGenEnabled === 'boolean') {
      next.visuals!.imageGenEnabled = patch.visuals.imageGenEnabled;
    }
    if (typeof patch.visuals.useActiveModelForVisuals === 'boolean') {
      next.visuals!.useActiveModelForVisuals = patch.visuals.useActiveModelForVisuals;
    }
    if (patch.visuals.geminiImageModel !== undefined) {
      const trimmed = patch.visuals.geminiImageModel.trim();
      if (trimmed) next.visuals!.geminiImageModel = trimmed;
      else delete next.visuals!.geminiImageModel;
    }
    if (patch.visuals.openaiImageModel !== undefined) {
      const trimmed = patch.visuals.openaiImageModel.trim();
      if (trimmed) next.visuals!.openaiImageModel = trimmed;
      else delete next.visuals!.openaiImageModel;
    }
  }

  writeStoredSettings(next);
  return next;
}
