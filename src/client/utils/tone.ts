import { DEFAULT_TONE, isConversationTone } from '../../shared/types';
import type { ConversationTone } from '../../shared/types';

export const TONE_STORAGE_KEY = 'scavenger.tone';

export function readStoredTone(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): ConversationTone {
  try {
    const raw = storage?.getItem(TONE_STORAGE_KEY)?.trim().toLowerCase();
    return isConversationTone(raw) ? raw : DEFAULT_TONE;
  } catch {
    return DEFAULT_TONE;
  }
}

export function writeStoredTone(
  tone: ConversationTone,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): void {
  try {
    storage?.setItem(TONE_STORAGE_KEY, tone);
  } catch {
    // Ignore storage errors in restricted environments
  }
}
