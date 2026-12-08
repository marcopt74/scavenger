import type { HealthInfo } from '../shared/types.js';
import { DEFAULT_MODELS, getConfiguredProviders, getDefaultProviderSelection } from './config.js';
import { checkD2Available, isImageGenConfigured } from './tools/visualTools.js';

/**
 * Single source of truth for `/api/health` and post-settings-update health snapshots.
 */
export async function buildHealthSnapshot(): Promise<HealthInfo> {
  const selection = getDefaultProviderSelection();
  return {
    ok: true,
    defaultProvider: selection.provider,
    defaultModel: selection.model || DEFAULT_MODELS[selection.provider],
    defaultBaseUrl: selection.baseUrl,
    configuredProviders: getConfiguredProviders(),
    d2Available: await checkD2Available(),
    imageGenAvailable: isImageGenConfigured(),
    suggestedRepoPath: process.cwd(),
  };
}
