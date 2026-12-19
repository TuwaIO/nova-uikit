/**
 * @file Theme helpers, 3-state system/light/dark controller, and 7 × 6 system-badge pixel geometry shared by the
 * Storybook manager (`.storybook/manager.jsx`, `.storybook/ThemeSwitcher.tsx`) and preview (`.storybook/preview.tsx`).
 * Pure TypeScript without React or Storybook imports so both builds and Node unit tests bundle it cleanly.
 *
 * Synced 1-to-1 with `@tuwaio/docs-ui` (`1.0.0-feat-payments-alpha.9.90813e3`, `dist/theme.js`). Theme choice is stored
 * in Session Storage under {@link THEME_STORAGE_KEY} only after the visitor switches away from system mode, and removed
 * when returning to `'system'` (TUWA Cookie Policy).
 */

/** A resolved visual theme rendered on screen. */
export type ResolvedTheme = 'light' | 'dark';

/** A stored theme preference (`'system'` follows the operating system). */
export type ThemePreference = ResolvedTheme | 'system';

/** Localized accessible names and tooltips for the four states of the theme switch. */
export interface ThemeStateLabels {
  /** Following the OS theme while resolved to dark. */
  systemDark: string;
  /** Following the OS theme while resolved to light. */
  systemLight: string;
  /** Manually pinned to dark. */
  dark: string;
  /** Manually pinned to light. */
  light: string;
}

/** A single coordinate on the 7 × 6 system badge pixel grid. */
export type BadgePixel = readonly [x: number, y: number];

/** Snapshot exposed by {@link StorybookThemeController}. */
export interface StorybookThemeSnapshot {
  /** Active user preference (`'system'`, `'light'`, or `'dark'`). */
  preference: ThemePreference;
  /** Current operating-system theme from `prefers-color-scheme`. */
  systemTheme: ResolvedTheme;
  /** Resolved visual theme applied to both manager and preview. */
  resolvedTheme: ResolvedTheme;
  /** `true` when following the operating-system theme. */
  isSystem: boolean;
}

/** Minimal storage surface for reading/writing the theme preference. */
export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Minimal `window` surface for reading and subscribing to `prefers-color-scheme`. */
export interface ThemeMatchMediaWindow {
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
    removeEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
    addListener?: (listener: (event: { matches: boolean }) => void) => void;
    removeListener?: (listener: (event: { matches: boolean }) => void) => void;
  };
}

/** Controller managing 3-state theme preference, storage, and dynamic OS theme updates. */
export interface StorybookThemeController {
  /** Returns the current immutable theme snapshot. */
  getSnapshot(): StorybookThemeSnapshot;
  /** Subscribes to snapshot changes (toggles or OS theme changes). */
  subscribe(listener: (snapshot: StorybookThemeSnapshot) => void): () => void;
  /** Cycles the theme using {@link nextThemeValue}, persists to Session Storage, and notifies listeners. */
  toggle(): StorybookThemeSnapshot;
  /** Subscribes to `prefers-color-scheme: dark` changes and returns an unsubscribe cleanup. */
  connectSystemListener(): () => void;
}

/** Session Storage key shared by the Storybook manager and preview iframe. */
export const THEME_STORAGE_KEY = 'tuwa-storybook-theme';

/** Channel event emitted by the manager with the resolved `'light' | 'dark'` theme. */
export const SET_THEME_EVENT = 'tuwa/set-theme';

/** Channel event emitted by the preview iframe on mount to request the current resolved theme. */
export const REQUEST_THEME_EVENT = 'tuwa/request-theme';

/** Media query tracking the operating-system dark mode preference. */
export const COLOR_SCHEME_DARK_QUERY = '(prefers-color-scheme: dark)';

/** Default English state labels for the theme switch (matches `@tuwaio/docs-ui` alpha.9). */
export const DEFAULT_THEME_LABELS: Readonly<ThemeStateLabels> = {
  systemDark: 'Theme: follows system (dark)',
  systemLight: 'Theme: follows system (light)',
  dark: 'Theme: dark',
  light: 'Theme: light',
};

/**
 * 7 × 6 pixel bitmap of the desktop monitor badge rendered on the bottom-right corner of the theme knob while
 * following the system theme (`#` = lit pixel, `.` = empty; 22 lit pixels).
 */
export const SYSTEM_BADGE_ROWS = ['#######', '#.....#', '#.....#', '#######', '...#...', '..###..'] as const;

/**
 * The 22 lit pixels of the monitor badge, ordered by angle around the grid centre `(3, 2.5)` so each pixel travels
 * along a short, consistent stagger path when switching into system mode.
 */
export const SYSTEM_BADGE_PIXELS: readonly BadgePixel[] = SYSTEM_BADGE_ROWS.flatMap((row, y) =>
  [...row].flatMap((cell, x): BadgePixel[] => (cell === '#' ? [[x, y] as const] : [])),
).sort(([ax, ay], [bx, by]) => Math.atan2(ay - 2.5, ax - 3) - Math.atan2(by - 2.5, bx - 3));

/**
 * Computes the next theme preference when the two-state theme switch is toggled.
 *
 * Clicking toward the side that matches the current operating-system theme returns to `'system'` instead of adding a
 * third slider stop or a separate storage key; clicking toward the opposite side pins that explicit theme.
 *
 * @param resolvedTheme - The currently rendered theme (`'dark'` or `'light'`).
 * @param systemTheme - The current OS theme (`'dark'`, `'light'`, or `undefined` when unavailable).
 * @returns The next preference (`'system'`, `'light'`, or `'dark'`).
 */
export function nextThemeValue(resolvedTheme: string | undefined, systemTheme?: string | undefined): ThemePreference {
  const next: ResolvedTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
  return systemTheme && next === systemTheme ? 'system' : next;
}

/**
 * Builds the accessible `aria-label` and tooltip text describing the current theme switch state.
 *
 * @param resolvedTheme - The currently rendered theme (`'dark'` or anything else for light).
 * @param system - Whether the preference is `'system'` (following the OS theme).
 * @param labels - Localized state labels (default: {@link DEFAULT_THEME_LABELS}).
 * @returns State label string (e.g. `'Theme: follows system (dark)'`, `'Theme: dark'`, `'Theme: light'`).
 */
export function themeSwitchLabel(
  resolvedTheme: string,
  system = false,
  labels: ThemeStateLabels = DEFAULT_THEME_LABELS,
): string {
  const isDark = resolvedTheme === 'dark';
  if (system) return isDark ? labels.systemDark : labels.systemLight;
  return isDark ? labels.dark : labels.light;
}

/**
 * Normalizes a stored preference string into a valid {@link ThemePreference}.
 * Empty, unknown, or `'system'` values resolve to `'system'`; legacy `'light'` and `'dark'` values are preserved.
 *
 * @param value - Raw value read from storage.
 * @returns Normalized theme preference.
 */
export function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === 'dark' || value === 'light') return value;
  return 'system';
}

function defaultStorage(): ThemeStorage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Reads the theme preference saved under {@link THEME_STORAGE_KEY}. Defaults to `'system'` when empty or unavailable.
 *
 * @param storage - Optional storage implementation (defaults to `window.sessionStorage`).
 * @returns Saved preference or `'system'`.
 */
export function readStoredThemePreference(storage: ThemeStorage | null = defaultStorage()): ThemePreference {
  if (!storage) return 'system';
  try {
    return normalizeThemePreference(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/**
 * Persists a manual `'light'` or `'dark'` preference under {@link THEME_STORAGE_KEY}, or clears the key when returning
 * to `'system'` so no storage entry remains when following the OS default.
 *
 * @param preference - Preference to persist.
 * @param storage - Optional storage implementation (defaults to `window.sessionStorage`).
 */
export function storeThemePreference(
  preference: ThemePreference,
  storage: ThemeStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    if (preference === 'system') {
      storage.removeItem(THEME_STORAGE_KEY);
    } else {
      storage.setItem(THEME_STORAGE_KEY, preference);
    }
  } catch {
    // Storage blocked (strict private mode): preference stays active in memory for the current session
  }
}

/**
 * Reads the current operating-system theme via `prefers-color-scheme: dark`.
 *
 * @param win - Window-like object providing `matchMedia`.
 * @returns `'dark'` when OS prefers dark mode, otherwise `'light'`.
 */
export function getSystemTheme(
  win: ThemeMatchMediaWindow | undefined = typeof window !== 'undefined' ? window : undefined,
): ResolvedTheme {
  return win?.matchMedia?.(COLOR_SCHEME_DARK_QUERY)?.matches ? 'dark' : 'light';
}

/**
 * Resolves a {@link ThemePreference} against the current operating-system theme.
 *
 * @param preference - Active preference (`'system'`, `'light'`, or `'dark'`).
 * @param systemTheme - Current OS theme.
 * @returns Resolved `'light' | 'dark'` visual theme.
 */
export function resolveTheme(preference: ThemePreference, systemTheme: ResolvedTheme): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference;
}

/**
 * Subscribes to operating-system `prefers-color-scheme: dark` changes.
 *
 * @param listener - Invoked with the new resolved OS theme on change.
 * @param win - Window-like object providing `matchMedia`.
 * @returns Unsubscribe cleanup function.
 */
export function subscribeSystemTheme(
  listener: (systemTheme: ResolvedTheme) => void,
  win: ThemeMatchMediaWindow | undefined = typeof window !== 'undefined' ? window : undefined,
): () => void {
  const media = win?.matchMedia?.(COLOR_SCHEME_DARK_QUERY);
  if (!media) return () => undefined;
  const handleChange = (event: { matches: boolean }) => {
    listener(event.matches ? 'dark' : 'light');
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener?.('change', handleChange);
  }
  if (typeof media.addListener === 'function') {
    media.addListener(handleChange);
    return () => media.removeListener?.(handleChange);
  }
  return () => undefined;
}

/**
 * Creates a 3-state theme controller for Storybook's manager UI and preview channel sync.
 * Nothing is written to storage until the user toggles away from `'system'`.
 *
 * @param options - Optional storage and window overrides for testing.
 * @returns A {@link StorybookThemeController}.
 */
export function createStorybookThemeController(options?: {
  storage?: ThemeStorage | null;
  win?: ThemeMatchMediaWindow;
}): StorybookThemeController {
  const storage = options && 'storage' in options ? (options.storage ?? null) : defaultStorage();
  const win = options && 'win' in options ? options.win : typeof window !== 'undefined' ? window : undefined;

  const makeSnapshot = (preference: ThemePreference, systemTheme: ResolvedTheme): StorybookThemeSnapshot => ({
    preference,
    systemTheme,
    resolvedTheme: resolveTheme(preference, systemTheme),
    isSystem: preference === 'system',
  });

  let snapshot = makeSnapshot(readStoredThemePreference(storage), getSystemTheme(win));
  const listeners = new Set<(next: StorybookThemeSnapshot) => void>();

  const update = (nextPreference: ThemePreference, nextSystem: ResolvedTheme) => {
    const next = makeSnapshot(nextPreference, nextSystem);
    if (
      next.preference === snapshot.preference &&
      next.systemTheme === snapshot.systemTheme &&
      next.resolvedTheme === snapshot.resolvedTheme
    ) {
      return snapshot;
    }
    snapshot = next;
    listeners.forEach((listener) => listener(snapshot));
    return snapshot;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    toggle() {
      const nextPreference = nextThemeValue(snapshot.resolvedTheme, snapshot.systemTheme);
      storeThemePreference(nextPreference, storage);
      return update(nextPreference, snapshot.systemTheme);
    },
    connectSystemListener() {
      return subscribeSystemTheme((nextSystem) => {
        // Keep manual pins untouched; when in `'system'` mode this updates `resolvedTheme` dynamically
        // without creating a storage key.
        update(snapshot.preference, nextSystem);
      }, win);
    },
  };
}

/**
 * Computes fixed viewport coordinates for the portaled toolbar tooltip so it stays below the trigger
 * and is never clipped by Storybook's `overflow-y: hidden` toolbar or viewport edges.
 *
 * @param triggerRect - Trigger button bounding rect.
 * @param tooltipWidth - Measured tooltip width in pixels.
 * @param viewportWidth - Current viewport width (`window.innerWidth`).
 * @param gap - Vertical gap below the trigger in pixels (default `8`).
 * @param margin - Minimum horizontal margin from viewport edges in pixels (default `8`).
 * @returns Clamped `{ top, left }` coordinates in pixels.
 */
export function computeTooltipPosition(
  triggerRect: { left: number; right: number; bottom: number },
  tooltipWidth: number,
  viewportWidth: number,
  gap = 8,
  margin = 8,
): { top: number; left: number } {
  const maxLeft = Math.max(margin, viewportWidth - tooltipWidth - margin);
  const left = Math.max(margin, Math.min(triggerRect.left, maxLeft));
  return { top: triggerRect.bottom + gap, left };
}
