import { describe, expect, it, vi } from 'vitest';

import { storybookLabels } from './labels';
import { STORYBOOK_LOCALES } from './locale';
import {
  computeTooltipPosition,
  createStorybookThemeController,
  DEFAULT_THEME_LABELS,
  getSystemTheme,
  nextThemeValue,
  normalizeThemePreference,
  readStoredThemePreference,
  resolveTheme,
  storeThemePreference,
  SYSTEM_BADGE_PIXELS,
  SYSTEM_BADGE_ROWS,
  THEME_STORAGE_KEY,
  themeSwitchLabel,
} from './theme';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => (store.has(key) ? store.get(key)! : null)),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, String(value));
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    snapshot: () => Object.fromEntries(store.entries()),
  };
}

function createMockMatchMedia(initialDark: boolean) {
  let matches = initialDark;
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const media = {
    get matches() {
      return matches;
    },
    addEventListener: vi.fn((type: string, listener: (event: { matches: boolean }) => void) => {
      if (type === 'change') listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: (event: { matches: boolean }) => void) => {
      if (type === 'change') listeners.delete(listener);
    }),
  };
  return {
    window: {
      matchMedia: vi.fn(() => media),
    } as unknown as Pick<Window, 'matchMedia'>,
    media,
    setDark(nextDark: boolean) {
      matches = nextDark;
      listeners.forEach((listener) => listener({ matches: nextDark }));
    },
  };
}

describe('SYSTEM_BADGE_PIXELS', () => {
  it('encodes the 7x6 monitor bitmap with exactly 22 lit pixels ordered by angle around centre', () => {
    expect(SYSTEM_BADGE_ROWS).toEqual(['#######', '#.....#', '#.....#', '#######', '...#...', '..###..']);
    expect(SYSTEM_BADGE_PIXELS).toHaveLength(22);

    for (const [x, y] of SYSTEM_BADGE_PIXELS) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(7);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(6);
      expect(SYSTEM_BADGE_ROWS[y][x]).toBe('#');
    }

    const angles = SYSTEM_BADGE_PIXELS.map(([x, y]) => Math.atan2(y - 2.5, x - 3));
    for (let i = 1; i < angles.length; i += 1) {
      expect(angles[i]).toBeGreaterThanOrEqual(angles[i - 1]);
    }
  });
});

describe('nextThemeValue', () => {
  it('cycles system -> opposite manual -> system when OS is dark', () => {
    expect(nextThemeValue('dark', 'dark')).toBe('light');
    expect(nextThemeValue('light', 'dark')).toBe('system');
  });

  it('cycles system -> opposite manual -> system when OS is light', () => {
    expect(nextThemeValue('light', 'light')).toBe('dark');
    expect(nextThemeValue('dark', 'light')).toBe('system');
  });

  it('toggles between dark and light when OS preference is unavailable', () => {
    expect(nextThemeValue('dark', undefined)).toBe('light');
    expect(nextThemeValue('light', undefined)).toBe('dark');
  });
});

describe('themeSwitchLabel and localized themeState labels', () => {
  it('builds the default English labels for all four states', () => {
    expect(themeSwitchLabel('dark', true)).toBe(DEFAULT_THEME_LABELS.systemDark);
    expect(themeSwitchLabel('light', true)).toBe(DEFAULT_THEME_LABELS.systemLight);
    expect(themeSwitchLabel('dark', false)).toBe(DEFAULT_THEME_LABELS.dark);
    expect(themeSwitchLabel('light', false)).toBe(DEFAULT_THEME_LABELS.light);
  });

  it('provides exact localized themeState copy for en, uk, and zh-CN', () => {
    expect(storybookLabels.en.themeState).toEqual({
      systemDark: 'Theme: follows system (dark)',
      systemLight: 'Theme: follows system (light)',
      dark: 'Theme: dark',
      light: 'Theme: light',
    });
    expect(storybookLabels.uk.themeState).toEqual({
      systemDark: 'Тема: підхоплюється з системи (зараз темна)',
      systemLight: 'Тема: підхоплюється з системи (зараз світла)',
      dark: 'Тема: темна',
      light: 'Тема: світла',
    });
    expect(storybookLabels['zh-CN'].themeState).toEqual({
      systemDark: '主题：跟随系统设置（深色）',
      systemLight: '主题：跟随系统设置（浅色）',
      dark: '主题：深色',
      light: '主题：浅色',
    });

    for (const locale of STORYBOOK_LOCALES) {
      const state = storybookLabels[locale].themeState;
      expect(themeSwitchLabel('dark', true, state)).toBe(state.systemDark);
      expect(themeSwitchLabel('light', true, state)).toBe(state.systemLight);
      expect(themeSwitchLabel('dark', false, state)).toBe(state.dark);
      expect(themeSwitchLabel('light', false, state)).toBe(state.light);
    }
  });
});

describe('theme preference storage and normalization', () => {
  it('defaults to system when storage is empty or invalid and respects legacy light/dark values', () => {
    expect(normalizeThemePreference(null)).toBe('system');
    expect(normalizeThemePreference('')).toBe('system');
    expect(normalizeThemePreference('system')).toBe('system');
    expect(normalizeThemePreference('unknown')).toBe('system');
    expect(normalizeThemePreference('light')).toBe('light');
    expect(normalizeThemePreference('dark')).toBe('dark');

    const empty = createMemoryStorage();
    expect(readStoredThemePreference(empty)).toBe('system');

    const legacyDark = createMemoryStorage({ [THEME_STORAGE_KEY]: 'dark' });
    expect(readStoredThemePreference(legacyDark)).toBe('dark');

    const legacyLight = createMemoryStorage({ [THEME_STORAGE_KEY]: 'light' });
    expect(readStoredThemePreference(legacyLight)).toBe('light');
  });

  it('persists manual preferences and removes the storage key when returning to system', () => {
    const storage = createMemoryStorage();
    storeThemePreference('dark', storage);
    expect(storage.snapshot()).toEqual({ [THEME_STORAGE_KEY]: 'dark' });

    storeThemePreference('light', storage);
    expect(storage.snapshot()).toEqual({ [THEME_STORAGE_KEY]: 'light' });

    storeThemePreference('system', storage);
    expect(storage.snapshot()).toEqual({});
  });

  it('ignores storage errors in restricted browsing modes', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readStoredThemePreference(blocked)).toBe('system');
    expect(() => storeThemePreference('dark', blocked)).not.toThrow();
    expect(() => storeThemePreference('system', blocked)).not.toThrow();
  });
});

describe('resolveTheme and getSystemTheme', () => {
  it('resolves system mode from matchMedia and manual modes directly', () => {
    expect(getSystemTheme(createMockMatchMedia(true).window)).toBe('dark');
    expect(getSystemTheme(createMockMatchMedia(false).window)).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
  });
});

describe('createStorybookThemeController', () => {
  it('defaults to system without writing storage, follows OS switches, and cycles cleanly', () => {
    const storage = createMemoryStorage();
    const mm = createMockMatchMedia(true);
    const controller = createStorybookThemeController({ storage, win: mm.window });
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    const disconnectOs = controller.connectSystemListener();

    // Initial state: system (dark), nothing written to storage
    expect(controller.getSnapshot()).toEqual({
      preference: 'system',
      systemTheme: 'dark',
      resolvedTheme: 'dark',
      isSystem: true,
    });
    expect(storage.setItem).not.toHaveBeenCalled();

    // OS switches to light while in system mode -> updates resolvedTheme dynamically, still no storage write
    mm.setDark(false);
    expect(controller.getSnapshot()).toEqual({
      preference: 'system',
      systemTheme: 'light',
      resolvedTheme: 'light',
      isSystem: true,
    });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(listener).toHaveBeenCalledTimes(1);

    // Click 1 (OS is light): pins manual dark and persists
    controller.toggle();
    expect(controller.getSnapshot()).toEqual({
      preference: 'dark',
      systemTheme: 'light',
      resolvedTheme: 'dark',
      isSystem: false,
    });
    expect(storage.snapshot()).toEqual({ [THEME_STORAGE_KEY]: 'dark' });

    // OS changes to dark while manually pinned to dark: stays manual (not system) and does not overwrite storage
    storage.setItem.mockClear();
    mm.setDark(true);
    expect(controller.getSnapshot()).toEqual({
      preference: 'dark',
      systemTheme: 'dark',
      resolvedTheme: 'dark',
      isSystem: false,
    });
    expect(storage.setItem).not.toHaveBeenCalled();

    // Click 2 (now OS is dark, current is dark): pins manual light
    controller.toggle();
    expect(controller.getSnapshot()).toEqual({
      preference: 'light',
      systemTheme: 'dark',
      resolvedTheme: 'light',
      isSystem: false,
    });
    expect(storage.snapshot()).toEqual({ [THEME_STORAGE_KEY]: 'light' });

    // Click 3 (OS is dark, current is light): returns to system and removes storage key
    controller.toggle();
    expect(controller.getSnapshot()).toEqual({
      preference: 'system',
      systemTheme: 'dark',
      resolvedTheme: 'dark',
      isSystem: true,
    });
    expect(storage.snapshot()).toEqual({});

    disconnectOs();
    unsubscribe();
    expect(mm.media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('honors legacy saved manual theme on initial load and ignores OS changes until toggled back to system', () => {
    const storage = createMemoryStorage({ [THEME_STORAGE_KEY]: 'light' });
    const mm = createMockMatchMedia(true);
    const controller = createStorybookThemeController({ storage, win: mm.window });
    const disconnectOs = controller.connectSystemListener();

    expect(controller.getSnapshot()).toEqual({
      preference: 'light',
      systemTheme: 'dark',
      resolvedTheme: 'light',
      isSystem: false,
    });

    // OS flips from dark to light and back to dark; manual pin remains light
    mm.setDark(false);
    expect(controller.getSnapshot().resolvedTheme).toBe('light');
    expect(controller.getSnapshot().isSystem).toBe(false);

    mm.setDark(true);
    expect(controller.getSnapshot().resolvedTheme).toBe('light');
    expect(controller.getSnapshot().isSystem).toBe(false);

    // Toggle toward OS dark returns to system
    controller.toggle();
    expect(controller.getSnapshot()).toEqual({
      preference: 'system',
      systemTheme: 'dark',
      resolvedTheme: 'dark',
      isSystem: true,
    });
    expect(storage.snapshot()).toEqual({});

    disconnectOs();
  });
});

describe('computeTooltipPosition', () => {
  it('places the tooltip below the trigger and clamps horizontally within the viewport', () => {
    // Standard left-side toolbar position
    expect(computeTooltipPosition({ left: 96, right: 160, bottom: 36 }, 200, 1280)).toEqual({
      top: 44,
      left: 96,
    });

    // Trigger near right edge clamps left so tooltip stays 8px inside viewport
    expect(computeTooltipPosition({ left: 1180, right: 1244, bottom: 36 }, 220, 1280)).toEqual({
      top: 44,
      left: 1052,
    });

    // Trigger at far left edge clamps to 8px margin
    expect(computeTooltipPosition({ left: 2, right: 66, bottom: 36 }, 200, 360)).toEqual({
      top: 44,
      left: 8,
    });

    // Narrow viewport where tooltip is wider than available width still keeps left >= margin
    expect(computeTooltipPosition({ left: 100, right: 164, bottom: 36 }, 340, 320)).toEqual({
      top: 44,
      left: 8,
    });
  });
});
