import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { storybookLabels } from '../i18n/labels';
import { SYSTEM_BADGE_PIXELS } from '../i18n/theme';

// Minimal hook harness so ThemeSwitcher can be rendered and interacted with in the Node Vitest project
// without adding a DOM testing dependency.
const harness = vi.hoisted(() => {
  type Slot = { deps?: readonly unknown[]; value?: unknown; cleanup?: unknown };
  const slots: Slot[] = [];
  let slotIndex = 0;
  let rendering = false;
  let rerenderRequested = false;
  const pendingEffects: Array<() => void> = [];

  const depsChanged = (prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined) =>
    !prev || !next || prev.length !== next.length || prev.some((dep, i) => !Object.is(dep, next[i]));

  const nextSlot = (): Slot => {
    slots[slotIndex] ??= {};
    return slots[slotIndex++];
  };

  const hooks = {
    useState(initial: unknown) {
      const slot = nextSlot();
      if (!('value' in slot)) slot.value = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      return [
        slot.value,
        (next: unknown) => {
          const resolved = typeof next === 'function' ? (next as (prev: unknown) => unknown)(slot.value) : next;
          if (!Object.is(slot.value, resolved)) {
            slot.value = resolved;
            if (rendering) rerenderRequested = true;
          }
        },
      ];
    },
    useRef(initial: unknown) {
      const slot = nextSlot();
      if (!('value' in slot)) slot.value = { current: initial };
      return slot.value;
    },
    useCallback(callback: unknown, deps: readonly unknown[]) {
      const slot = nextSlot();
      if (depsChanged(slot.deps, deps)) {
        slot.value = callback;
        slot.deps = deps;
      }
      return slot.value;
    },
    useEffect(effect: () => unknown, deps?: readonly unknown[]) {
      const slot = nextSlot();
      if (depsChanged(slot.deps, deps)) {
        slot.deps = deps;
        pendingEffects.push(() => {
          if (typeof slot.cleanup === 'function') slot.cleanup();
          slot.cleanup = effect();
        });
      }
    },
    useLayoutEffect(effect: () => unknown, deps?: readonly unknown[]) {
      hooks.useEffect(effect, deps);
    },
    useId() {
      const slot = nextSlot();
      if (!('value' in slot)) slot.value = `tuwa-tip-${slotIndex}`;
      return slot.value;
    },
  };

  return {
    hooks,
    render<T>(fn: () => T): T {
      let result!: T;
      for (let pass = 0; pass < 10; pass += 1) {
        slotIndex = 0;
        rendering = true;
        rerenderRequested = false;
        result = fn();
        rendering = false;
        if (!rerenderRequested) break;
        pendingEffects.length = 0;
      }
      while (pendingEffects.length) pendingEffects.shift()!();
      return result;
    },
    reset() {
      for (const slot of slots) {
        if (typeof slot.cleanup === 'function') slot.cleanup();
      }
      slots.length = 0;
      pendingEffects.length = 0;
      slotIndex = 0;
      rendering = false;
      rerenderRequested = false;
    },
  };
});

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    default: { ...actual, ...harness.hooks },
    ...harness.hooks,
  };
});

import { ThemeSwitcher, type ThemeSwitcherProps } from './ThemeSwitcher';

type ElementNode = ReactElement<Record<string, unknown>>;

function renderTree(props: ThemeSwitcherProps): ElementNode {
  return harness.render(() => ThemeSwitcher(props) as ElementNode);
}

function resetHarness() {
  harness.reset();
}

function collectElements(node: ReactNode, out: ElementNode[] = []): ElementNode[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if ('type' in node && 'props' in node) {
    const element = node as ElementNode;
    out.push(element);
    collectElements(element.props.children as ReactNode, out);
  }
  return out;
}

function hasClass(element: ElementNode, className: string): boolean {
  const value = String(element.props.className ?? '');
  return value.split(/\s+/).includes(className);
}

function textContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return textContent((node as ElementNode).props.children as ReactNode);
  }
  return '';
}

afterEach(() => {
  resetHarness();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ThemeSwitcher', () => {
  it('renders the 7x6 SVG monitor badge with 22 pixel rects in system mode and links button to tooltip via aria-describedby', () => {
    const tree = renderTree({
      theme: 'dark',
      system: true,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    const elements = collectElements(tree);

    const button = elements.find((el) => el.type === 'button')!;
    expect(button.props.role).toBe('switch');
    expect(button.props['aria-checked']).toBe(true);
    expect(button.props['aria-label']).toBe('Theme: follows system (dark)');
    expect(button.props.title).toBeUndefined();

    const tooltip = elements.find((el) => el.props.role === 'tooltip')!;
    expect(tooltip).toBeDefined();
    expect(button.props['aria-describedby']).toBe(tooltip.props.id);
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip')).toBe(true);
    expect(textContent(tooltip)).toBe('Theme: follows system (dark)');

    const dot = elements.find((el) => hasClass(el, 'tuwa-theme-switch__tooltip-dot'));
    expect(dot).toBeDefined();

    const svg = elements.find((el) => el.type === 'svg' && hasClass(el, 'tuwa-theme-switch__system-svg'))!;
    expect(svg).toBeDefined();
    expect(svg.props.viewBox).toBe('0 0 7 6');
    expect(svg.props['aria-hidden']).toBe('true');

    const rects = collectElements(svg).filter((el) => el.type === 'rect');
    expect(rects).toHaveLength(22);
    rects.forEach((rect, index) => {
      expect(rect.props.className).toBe('tuwa-theme-switch__system-pixel');
      expect(rect.props.x).toBe(SYSTEM_BADGE_PIXELS[index][0]);
      expect(rect.props.y).toBe(SYSTEM_BADGE_PIXELS[index][1]);
      expect(rect.props.width).toBe(1.04);
      expect(rect.props.height).toBe(1.04);
      expect(rect.props.fill).toBe('currentColor');
    });
  });

  it('omits the monitor badge and tooltip dot when in manual mode and animates transitions cleanly', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
      setTimeout,
      clearTimeout,
    });

    // Start in manual light
    let tree = renderTree({
      theme: 'light',
      system: false,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    let elements = collectElements(tree);
    expect(elements.find((el) => hasClass(el, 'tuwa-theme-switch__system'))).toBeUndefined();
    expect(elements.find((el) => hasClass(el, 'tuwa-theme-switch__tooltip-dot'))).toBeUndefined();

    // Switch into system dark -> enters with --enter class
    tree = renderTree({
      theme: 'dark',
      system: true,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    elements = collectElements(tree);
    let badge = elements.find((el) => hasClass(el, 'tuwa-theme-switch__system'))!;
    expect(badge).toBeDefined();
    expect(hasClass(badge, 'tuwa-theme-switch__system--enter')).toBe(true);

    // Switch back to manual light -> plays --leave animation and clears onAnimationEnd
    tree = renderTree({
      theme: 'light',
      system: false,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    elements = collectElements(tree);
    badge = elements.find((el) => hasClass(el, 'tuwa-theme-switch__system'))!;
    expect(badge).toBeDefined();
    expect(hasClass(badge, 'tuwa-theme-switch__system--leave')).toBe(true);

    (badge.props.onAnimationEnd as () => void)();
    tree = renderTree({
      theme: 'light',
      system: false,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    expect(collectElements(tree).find((el) => hasClass(el, 'tuwa-theme-switch__system'))).toBeUndefined();
  });

  it('skips the leaving badge animation under prefers-reduced-motion', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query.includes('prefers-reduced-motion') }),
      setTimeout,
      clearTimeout,
    });

    renderTree({ theme: 'dark', system: true, onToggle: vi.fn(), labels: storybookLabels.en.themeState });
    const tree = renderTree({
      theme: 'light',
      system: false,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    expect(collectElements(tree).find((el) => hasClass(el, 'tuwa-theme-switch__system'))).toBeUndefined();
  });

  it('supports WCAG 1.4.13 Escape dismiss, hoverable tooltip, and clears dismissal on blur/mouseleave', () => {
    const baseProps: ThemeSwitcherProps = {
      theme: 'dark',
      system: true,
      onToggle: vi.fn(),
      labels: storybookLabels.uk.themeState,
    };

    // Initial render
    let tree = renderTree(baseProps);
    expect(hasClass(tree, 'tuwa-theme-switch-wrap')).toBe(true);
    expect(hasClass(tree, 'tuwa-theme-switch-wrap--dismissed')).toBe(false);

    // Hover button -> tooltip gets hover class
    const elements = collectElements(tree);
    let button = elements.find((el) => el.type === 'button')!;
    (button.props.onMouseEnter as () => void)();
    tree = renderTree(baseProps);
    let tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--hover')).toBe(true);
    expect(textContent(tooltip)).toBe(storybookLabels.uk.themeState.systemDark);

    // Move pointer onto tooltip -> remains visible
    (tooltip.props.onMouseEnter as () => void)();
    (button.props.onMouseLeave as (e: { relatedTarget: null }) => void)({ relatedTarget: null });
    tree = renderTree(baseProps);
    tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--hover')).toBe(true);

    // Press Escape -> dismisses tooltip (adds --dismissed and removes --hover)
    button = collectElements(tree).find((el) => el.type === 'button')!;
    (button.props.onKeyDown as (e: { key: string }) => void)({ key: 'Escape' });
    tree = renderTree(baseProps);
    expect(hasClass(tree, 'tuwa-theme-switch-wrap--dismissed')).toBe(true);
    tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--hover')).toBe(false);

    // Blur / mouse leave resets dismissed state
    button = collectElements(tree).find((el) => el.type === 'button')!;
    (button.props.onBlur as () => void)();
    tree = renderTree(baseProps);
    expect(hasClass(tree, 'tuwa-theme-switch-wrap--dismissed')).toBe(false);
  });

  it('shows tooltip on keyboard focus-visible and ignores non-focus-visible pointer focus', () => {
    const baseProps: ThemeSwitcherProps = {
      theme: 'light',
      system: false,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    };

    let tree = renderTree(baseProps);
    let button = collectElements(tree).find((el) => el.type === 'button')!;

    // Mouse focus (:focus-visible === false) should not stick tooltip open
    (button.props.onFocus as (e: { currentTarget: { matches: () => boolean } }) => void)({
      currentTarget: { matches: () => false },
    });
    tree = renderTree(baseProps);
    let tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--focus')).toBe(false);

    // Keyboard focus (:focus-visible === true) shows tooltip and Escape dismisses it
    button = collectElements(tree).find((el) => el.type === 'button')!;
    (button.props.onFocus as (e: { currentTarget: { matches: () => boolean } }) => void)({
      currentTarget: { matches: () => true },
    });
    tree = renderTree(baseProps);
    tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--focus')).toBe(true);

    button = collectElements(tree).find((el) => el.type === 'button')!;
    (button.props.onKeyDown as (e: { key: string }) => void)({ key: 'Escape' });
    tree = renderTree(baseProps);
    tooltip = collectElements(tree).find((el) => el.props.role === 'tooltip')!;
    expect(hasClass(tooltip, 'tuwa-theme-switch__tooltip--focus')).toBe(false);
  });

  it('portals the tooltip to document.body in browser environments so toolbar overflow never clips it', () => {
    const fakeBody = { nodeType: 1 } as unknown as HTMLElement;
    vi.stubGlobal('document', {
      body: fakeBody,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('window', {
      innerWidth: 1280,
      matchMedia: () => ({ matches: false }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setTimeout,
      clearTimeout,
    });

    const tree = renderTree({
      theme: 'dark',
      system: true,
      onToggle: vi.fn(),
      labels: storybookLabels.en.themeState,
    });
    const children = tree.props.children as unknown[];
    const portal = children[1] as { containerInfo?: unknown; children?: ElementNode };
    expect(portal.containerInfo).toBe(fakeBody);
    expect(portal.children?.props.role).toBe('tooltip');
    expect(hasClass(portal.children!, 'tuwa-theme-switch__tooltip--portal')).toBe(true);
  });

  it('renders localized zh-CN tooltip and accessible label', () => {
    const tree = renderTree({
      theme: 'light',
      system: true,
      onToggle: vi.fn(),
      labels: storybookLabels['zh-CN'].themeState,
    });
    const elements = collectElements(tree);
    const button = elements.find((el) => el.type === 'button')!;
    const tooltip = elements.find((el) => el.props.role === 'tooltip')!;

    expect(button.props['aria-label']).toBe(storybookLabels['zh-CN'].themeState.systemLight);
    expect(textContent(tooltip)).toBe(storybookLabels['zh-CN'].themeState.systemLight);
  });

  it('ships complete system-badge, tooltip, portal, and reduced-motion CSS in manager-head.html', () => {
    const managerHead = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'manager-head.html'),
      'utf8',
    );
    for (const selector of [
      '.tuwa-theme-switch-wrap',
      '.tuwa-theme-switch__system',
      '.tuwa-theme-switch__system-svg',
      '.tuwa-theme-switch__system-pixel',
      '.tuwa-theme-switch__system--enter .tuwa-theme-switch__system-pixel',
      '.tuwa-theme-switch__system--leave',
      '@keyframes tuwa-system-pixel-in',
      '@keyframes tuwa-system-fade-out',
      '.tuwa-theme-switch__tooltip',
      '.tuwa-theme-switch__tooltip--portal',
      '.tuwa-theme-switch__tooltip--hover',
      '.tuwa-theme-switch__tooltip--focus',
      '.tuwa-theme-switch__tooltip-dot',
    ]) {
      expect(managerHead).toContain(selector);
    }
  });
});
