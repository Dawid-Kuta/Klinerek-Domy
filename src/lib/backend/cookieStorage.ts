import type { SupportedStorage } from '@supabase/supabase-js';

/**
 * Storage sesyjny oparty o ciasteczka przeglądarki (document.cookie).
 * Zapewnia trwałość sesji po stronie ciasteczka bez użycia pamięci przeglądarkowej Web Storage.
 */
export function createCookieStorage(): SupportedStorage {
  const memoryFallback = new Map<string, string>();

  const readCookie = (key: string): string | null => {
    if (typeof document === 'undefined') {
      return memoryFallback.get(key) ?? null;
    }
    const encodedKey = `${encodeURIComponent(key)}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(encodedKey)) {
        return decodeURIComponent(trimmed.slice(encodedKey.length));
      }
    }
    return memoryFallback.get(key) ?? null;
  };

  return {
    getItem(key: string): string | null {
      return readCookie(key);
    },
    setItem(key: string, value: string): void {
      memoryFallback.set(key, value);
      if (typeof document !== 'undefined') {
        const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${secureFlag}`;
      }
    },
    removeItem(key: string): void {
      memoryFallback.delete(key);
      if (typeof document !== 'undefined') {
        document.cookie = `${encodeURIComponent(key)}=; Path=/; SameSite=Lax; Max-Age=0`;
      }
    },
  };
}
