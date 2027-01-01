/**
 * @file 3-state (`system` / `light` / `dark`) ThemeSwitcher synced 1-to-1 with
 * `@tuwaio/docs-ui@1.0.0-feat-payments-alpha.9.90813e3` (`dist/components/ThemeSwitcher.js`).
 *
 * Renders the pixel sun/moon switch knob, the framed 7 × 6 SVG pixel monitor badge (22 pixels) while
 * following the operating-system theme, and the paper-and-ink tooltip (`role="tooltip"`, `aria-describedby`,
 * hoverable, `Escape` dismiss per WCAG 1.4.13). In the browser the tooltip is portaled to `document.body`
 * with viewport-clamped fixed coordinates so Storybook's `overflow-y: hidden` toolbar never clips it.
 * Styles live in `.storybook/manager-head.html`.
 */

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { computeTooltipPosition, SYSTEM_BADGE_PIXELS, type ThemeStateLabels, themeSwitchLabel } from '../i18n/theme';

const cls = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ');

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

type Pixel = readonly [x: number, y: number, mark?: 'twinkle' | 'tl' | 'tr' | 'bl' | 'br'];

// The pixels of a 7 × 7 grid: a crescent moon with two stars that twinkle, and a sun with a round disc and eight rays
// prettier-ignore
const MOON: readonly Pixel[] = [
  [2, 0], [3, 0], [4, 0], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3], [2, 3],
  [0, 4], [1, 4], [2, 4], [1, 5], [2, 5], [3, 5], [2, 6], [3, 6], [4, 6], [6, 0, 'twinkle'], [5, 3, 'twinkle'],
];

// prettier-ignore
const SUN: readonly Pixel[] = [
  [2, 2, 'tl'], [3, 2], [4, 2, 'tr'], [2, 3], [3, 3], [4, 3], [2, 4, 'bl'], [3, 4], [4, 4, 'br'],
  [3, 0], [5, 1], [6, 3], [5, 5], [3, 6], [1, 5], [0, 3], [1, 1],
];

// Ordered by angle around the centre so each pixel travels a short path to the other picture
const byAngle = (pixels: readonly Pixel[]): readonly Pixel[] =>
  [...pixels].sort(([ax, ay], [bx, by]) => Math.atan2(ay - 3, ax - 3) - Math.atan2(by - 3, bx - 3));

const MOON_PATH = byAngle(MOON);
const SUN_PATH = byAngle(SUN);
const PIXEL_COUNT = Math.max(MOON_PATH.length, SUN_PATH.length);

export interface ThemeSwitcherProps {
  /** Resolved visual theme (`'dark'` selects the moon, anything else the sun). */
  theme: string;
  /** Whether the site follows the operating-system theme; renders the 7 × 6 pixel monitor badge on the knob. */
  system?: boolean;
  /** Called when the switch is clicked. */
  onToggle: () => void;
  /** Accessible name of the switch button; defaults to {@link themeSwitchLabel}. */
  ariaLabel?: string;
  /** Tooltip text; defaults to the computed accessible label. */
  title?: string;
  /** Localized state labels used when `ariaLabel` is omitted. */
  labels?: ThemeStateLabels;
}

export function ThemeSwitcher({ theme, system = false, onToggle, ariaLabel, title, labels }: ThemeSwitcherProps) {
  const tooltipId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);

  // The first render places the knob without moving it; subsequent toggles animate
  const [moved, setMoved] = useState(false);
  const [tooltipDismissed, setTooltipDismissed] = useState(false);
  const [triggerHovered, setTriggerHovered] = useState(false);
  const [tooltipHovered, setTooltipHovered] = useState(false);
  const [focusVisible, setFocusVisible] = useState(false);
  const [tooltipPos, setTooltipPos] = useState({ top: 0, left: 0 });
  const [prevSystem, setPrevSystem] = useState(system);
  const [badgePhase, setBadgePhase] = useState<'idle' | 'entering' | 'leaving'>('idle');

  if (prevSystem !== system) {
    setPrevSystem(system);
    if (system) {
      setBadgePhase('entering');
    } else if (!prefersReducedMotion()) {
      setBadgePhase('leaving');
    } else {
      setBadgePhase('idle');
    }
  }

  useEffect(() => {
    if (badgePhase !== 'leaving') return;
    const timer = window.setTimeout(() => setBadgePhase('idle'), 220);
    return () => window.clearTimeout(timer);
  }, [badgePhase]);

  const isDark = theme === 'dark';
  const pixels = isDark ? MOON_PATH : SUN_PATH;
  const computedLabel = ariaLabel ?? themeSwitchLabel(theme, system, labels);
  const tooltipText = title ?? computedLabel;
  const showBadge = system || badgePhase === 'leaving';

  const isHovered = triggerHovered || tooltipHovered;
  const isTooltipShown = (isHovered || focusVisible) && !tooltipDismissed;
  const isPortaled = typeof document !== 'undefined' && Boolean(document.body);

  const updateTooltipPosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const trigger = buttonRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = tooltipRef.current?.offsetWidth ?? 0;
    setTooltipPos(computeTooltipPosition(rect, width, window.innerWidth));
  }, []);

  useLayoutEffect(() => {
    if (!isPortaled || !isTooltipShown) return;
    updateTooltipPosition();
  }, [isPortaled, isTooltipShown, tooltipText, updateTooltipPosition]);

  useEffect(() => {
    if (!isPortaled || !isTooltipShown || typeof window === 'undefined') return;
    const sync = () => updateTooltipPosition();
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [isPortaled, isTooltipShown, updateTooltipPosition]);

  // WCAG 1.4.13: Escape dismisses a hovered tooltip even when the switch is not focused
  useEffect(() => {
    if (!isHovered || tooltipDismissed || typeof document === 'undefined') return;
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTooltipDismissed(true);
    };
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => document.removeEventListener('keydown', handleDocumentKeyDown);
  }, [isHovered, tooltipDismissed]);

  const handleTriggerMouseEnter = () => {
    setTriggerHovered(true);
    updateTooltipPosition();
  };

  const handleTriggerMouseLeave = (event: React.MouseEvent<HTMLButtonElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    const enteringTooltip = Boolean(nextTarget && tooltipRef.current?.contains(nextTarget));
    setTriggerHovered(false);
    if (enteringTooltip) {
      setTooltipHovered(true);
      return;
    }
    if (!tooltipHovered) {
      setTooltipDismissed(false);
    }
  };

  const handleTooltipMouseEnter = () => {
    setTooltipHovered(true);
  };

  const handleTooltipMouseLeave = (event: React.MouseEvent<HTMLSpanElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    const enteringTrigger = Boolean(nextTarget && buttonRef.current?.contains(nextTarget));
    setTooltipHovered(false);
    if (enteringTrigger) {
      setTriggerHovered(true);
      return;
    }
    if (!triggerHovered) {
      setTooltipDismissed(false);
    }
  };

  const tooltipNode = (
    <span
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      className={cls(
        'tuwa-theme-switch__tooltip',
        isPortaled && 'tuwa-theme-switch__tooltip--portal',
        isHovered && !tooltipDismissed && 'tuwa-theme-switch__tooltip--hover',
        focusVisible && !tooltipDismissed && 'tuwa-theme-switch__tooltip--focus',
      )}
      style={isPortaled ? { top: tooltipPos.top, left: tooltipPos.left } : undefined}
      onMouseEnter={handleTooltipMouseEnter}
      onMouseLeave={handleTooltipMouseLeave}
    >
      {system && <span aria-hidden="true" className="tuwa-theme-switch__tooltip-dot" />}
      {tooltipText}
    </span>
  );

  return (
    <span
      className={cls('tuwa-theme-switch-wrap', tooltipDismissed && 'tuwa-theme-switch-wrap--dismissed')}
      onMouseLeave={() => {
        if (!tooltipHovered) setTooltipDismissed(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={computedLabel}
        aria-describedby={tooltipId}
        onMouseEnter={handleTriggerMouseEnter}
        onMouseLeave={handleTriggerMouseLeave}
        onFocus={(event) => {
          const visible = event.currentTarget?.matches ? event.currentTarget.matches(':focus-visible') : true;
          if (visible) {
            setFocusVisible(true);
            updateTooltipPosition();
          }
        }}
        onBlur={() => {
          setFocusVisible(false);
          setTooltipDismissed(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setTooltipDismissed(true);
        }}
        onClick={() => {
          setMoved(true);
          onToggle();
        }}
        className={cls(
          'tuwa-theme-switch tuwa-switch-appear',
          isDark ? 'tuwa-theme-switch--dark' : 'tuwa-theme-switch--light',
        )}
      >
        <span
          aria-hidden="true"
          className={cls(
            'tuwa-theme-switch__knob',
            moved && (isDark ? 'tuwa-theme-switch__knob--to-dark' : 'tuwa-theme-switch__knob--to-light'),
          )}
        >
          <span className="tuwa-theme-switch__glow tuwa-theme-switch__glow--top" />
          <span className="tuwa-theme-switch__glow tuwa-theme-switch__glow--bottom" />
          <span className="tuwa-theme-switch__pixels">
            {Array.from({ length: PIXEL_COUNT }, (_, index) => {
              const pixel = pixels[index];
              const mark = pixel?.[2];
              return (
                <span
                  key={index}
                  className={cls(
                    'tuwa-theme-switch__pixel',
                    mark === 'twinkle' && 'tuwa-theme-switch__pixel--twinkle',
                    mark && mark !== 'twinkle' && `tuwa-theme-switch__pixel--${mark}`,
                  )}
                  style={
                    {
                      '--x': pixel ? pixel[0] : 3,
                      '--y': pixel ? pixel[1] : 3,
                      '--delay': `${index * 14}ms`,
                      '--twinkle-delay': `${(index % 4) * 600}ms`,
                      opacity: pixel ? 1 : 0,
                    } as React.CSSProperties
                  }
                />
              );
            })}
          </span>
          {/* A satellite around the moon, a planet around the sun, on a tilted orbit, for a moment after a change */}
          <span className="tuwa-theme-switch__orbit">
            <span className="tuwa-theme-switch__orbiter" />
          </span>
          {showBadge && (
            <span
              className={cls(
                'tuwa-theme-switch__system',
                badgePhase === 'entering' && 'tuwa-theme-switch__system--enter',
                badgePhase === 'leaving' && 'tuwa-theme-switch__system--leave',
              )}
              onAnimationEnd={badgePhase === 'leaving' ? () => setBadgePhase('idle') : undefined}
            >
              <svg viewBox="0 0 7 6" aria-hidden="true" className="tuwa-theme-switch__system-svg">
                {SYSTEM_BADGE_PIXELS.map(([x, y], index) => (
                  <rect
                    key={index}
                    className="tuwa-theme-switch__system-pixel"
                    x={x}
                    y={y}
                    width={1.04}
                    height={1.04}
                    fill="currentColor"
                    style={{ '--delay': `${index * 14}ms` } as React.CSSProperties}
                  />
                ))}
              </svg>
            </span>
          )}
        </span>
      </button>
      {isPortaled ? createPortal(tooltipNode, document.body) : tooltipNode}
    </span>
  );
}
