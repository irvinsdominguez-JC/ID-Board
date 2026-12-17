const GEMINI_KEY_STORAGE_KEY = 'storyboard-gemini-api-key-v1';

export interface StoredApiKeyResult {
  key: string;
  remembered: boolean;
}

export interface SaveApiKeyResult {
  persisted: boolean;
  storageError: string | null;
}

export function loadRememberedApiKey(): StoredApiKeyResult {
  try {
    const saved = window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY);
    if (saved && saved.trim().length > 0) {
      return { key: saved.trim(), remembered: true };
    }
    return { key: '', remembered: false };
  } catch {
    return { key: '', remembered: false };
  }
}

export function saveApiKeyPreference(key: string, remember: boolean): SaveApiKeyResult {
  const trimmed = key.trim();
  if (!trimmed) {
    clearRememberedApiKey();
    return { persisted: false, storageError: null };
  }

  if (!remember) {
    clearRememberedApiKey();
    return { persisted: false, storageError: null };
  }

  try {
    window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
    const verified = window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY);
    if (verified !== trimmed) {
      return {
        persisted: false,
        storageError:
          'Browser storage could not confirm the saved key. It will work for this page only and will not be remembered.',
      };
    }
    return { persisted: true, storageError: null };
  } catch {
    return {
      persisted: false,
      storageError:
        'Browser storage is blocked. The key is kept in memory for this page only and will not be remembered.',
    };
  }
}

export function clearRememberedApiKey(): void {
  try {
    window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors silently
  }
}
