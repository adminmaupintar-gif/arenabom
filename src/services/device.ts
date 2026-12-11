/**
 * Device identity and local settings manager
 * Uses both localStorage and IndexedDB fallback to ensure persistent device UUID
 */

const STORAGE_KEY = 'maupintar_arena_device_id';
const SETTINGS_KEY = 'maupintar_arena_settings';

export interface LocalGameSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  soundVolume: number;
  musicVolume: number;
  graphicsQuality: 'low' | 'medium' | 'high';
}

const DEFAULT_SETTINGS: LocalGameSettings = {
  soundEnabled: true,
  musicEnabled: true,
  soundVolume: 0.8,
  musicVolume: 0.5,
  graphicsQuality: 'medium',
};

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'dev-' + Math.random().toString(36).substring(2, 15) + '-' + Date.now().toString(36);
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server-side';

  let deviceId = localStorage.getItem(STORAGE_KEY);
  if (!deviceId) {
    deviceId = generateUUID();
    try {
      localStorage.setItem(STORAGE_KEY, deviceId);
    } catch {
      // Fallback
    }
  }

  // Also sync to IndexedDB for resilience
  try {
    const req = window.indexedDB.open('MauPintarDB', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('device', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('device', 'readwrite');
      tx.objectStore('device').put({ id: 'current', value: deviceId });
    };
  } catch {
    // IndexedDB not available
  }

  return deviceId;
}

export function loadLocalSettings(): LocalGameSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    }
  } catch {
    // Use default
  }
  return DEFAULT_SETTINGS;
}

export function saveLocalSettings(settings: Partial<LocalGameSettings>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadLocalSettings();
    const updated = { ...current, ...settings };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
  } catch {
    // Local storage full
  }
}

export const DEVICE_ID = getOrCreateDeviceId();
