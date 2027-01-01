/**
 * @file Text and icons that change in place: the letters both versions share glide to their new places, the others fade.
 */

import { AnimatePresence, motion, PresenceContext, useReducedMotion } from 'framer-motion';
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useNovaIcons } from '../hooks/useNovaIcons';
import { flyFrom, pixelsOf, type Point } from '../pixel/flight';
import { cn } from '../utils';
import { morphLetters } from './morphLetters';

/** How long a change of text takes, in seconds. */
const MORPH_SECONDS = 0.34;
const MORPH_EASE = [0.2, 0, 0, 1] as const;

/** Props of {@link MorphText}. */
export type MorphTextProps = {
  /** The text. A change of it is what gets animated. */
  children: string;
  /**
   * The text may take several lines, in a parent with a width of its own. Then it changes letter by letter only when both
   * versions fit on one line, and crossfades otherwise. Without it the text stays on one line, as in a badge or a button.
   */
  wrap?: boolean;
  /** Classes of the text. */
  className?: string;
};

/** The letters of a change, over the text that is hidden from the eye while it runs. */
function Letters({
  from,
  to,
  wrap,
  rootRef,
  textRef,
  onTooLong,
}: {
  from: string;
  to: string;
  wrap?: boolean;
  rootRef: RefObject<HTMLSpanElement | null>;
  textRef: RefObject<HTMLSpanElement | null>;
  onTooLong: () => void;
}) {
  const [shown, setShown] = useState(from);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const text = textRef.current;
    if (!root || !text) return;
    const fromWidth = root.getBoundingClientRect().width;
    const toWidth = text.getBoundingClientRect().width;
    if (wrap && Math.max(fromWidth, toWidth) > (root.parentElement?.getBoundingClientRect().width ?? Infinity)) {
      onTooLong();
      return;
    }
    // The width on screen before the letters change: motion measures them at this width, or in a parent aligned to the right
    // or the center they would leap sideways by the difference of the widths on the first frame
    root.style.width = `${fromWidth}px`;
    // In the next frame, not in this commit: motion can snapshot a letter only after the microtask that follows its mount, and
    // without a snapshot the letters jump instead of gliding. The frame in between shows the same text, so nothing is seen.
    // The browser animates the width, not motion: stopped while it still ran, motion wrote the width once more in its next
    // frame, after it had been taken off, and the text kept it: a label on two lines no longer wrapped.
    let width: Animation | undefined;
    const frame = requestAnimationFrame(() => {
      setShown(to);
      root.style.width = `${toWidth}px`;
      width = root.animate?.([{ width: `${fromWidth}px` }, { width: `${toWidth}px` }], {
        duration: MORPH_SECONDS * 1000,
        easing: `cubic-bezier(${MORPH_EASE.join(', ')})`,
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      width?.cancel();
    };
  }, [to, wrap, rootRef, textRef, onTooLong]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      root?.style.removeProperty('width');
    };
  }, [rootRef]);

  return (
    <AnimatePresence initial={false} mode="popLayout">
      {morphLetters(shown).map(({ key, letter }) => (
        <motion.span
          key={key}
          aria-hidden="true"
          layout="position"
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: MORPH_SECONDS, ease: MORPH_EASE }}
        >
          {letter}
        </motion.span>
      ))}
    </AnimatePresence>
  );
}

/** The old version fading out over the new one, for a text that takes several lines. */
function Crossfade({ from, textRef }: { from: string; textRef: RefObject<HTMLSpanElement | null> }) {
  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text?.animate) return;
    // A style of its own meanwhile, past a fault of Chrome: `dialogFrameHeight.ts` tells of it
    text.style.setProperty('will-change', 'opacity');
    const fade = text.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_SECONDS * 1000, easing: 'ease-out' });
    fade.onfinish = () => text.style.removeProperty('will-change');
  }, [textRef]);

  return (
    <motion.span
      aria-hidden="true"
      className="novacore:absolute novacore:inset-x-0 novacore:top-0"
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: MORPH_SECONDS, ease: MORPH_EASE }}
    >
      {from}
    </motion.span>
  );
}

/**
 * A text that morphs when it changes, as a status from "Pending" to "Success". At rest it is a plain text in a `span`, so lists
 * stay light and the text wraps and copies as usual; only the change is split into letters. One element holds the text
 * throughout, so a live region around it announces a change once. With `prefers-reduced-motion` the text just changes.
 *
 * @param props - See {@link MorphTextProps}.
 * @returns The text.
 */
export function MorphText({ children: text, wrap, className }: MorphTextProps) {
  const reduceMotion = useReducedMotion();
  const [settled, setSettled] = useState(text);
  const [isTooLong, setIsTooLong] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (text === settled) return;
    const timer = setTimeout(
      () => {
        setSettled(text);
        setIsTooLong(false);
      },
      reduceMotion ? 0 : MORPH_SECONDS * 1000 + 100,
    );
    return () => clearTimeout(timer);
  }, [text, settled, reduceMotion]);

  const isMorphing = !reduceMotion && text !== settled;
  const showsLetters = isMorphing && !isTooLong;

  return (
    <span
      ref={rootRef}
      className={cn(
        // The font of the place it stands in: with a class of Nova it may be the outermost part of Nova, which has its own
        isMorphing && 'novacore:relative novacore:[font-family:inherit]',
        showsLetters && 'novacore:inline-flex novacore:whitespace-pre',
        isMorphing && isTooLong && 'novacore:block',
        className,
      )}
    >
      {/* Its width is where the letters are going, and it is what a screen reader reads: the letters are hidden from it */}
      <span
        ref={textRef}
        className={cn(
          showsLetters && 'novacore:pointer-events-none novacore:absolute novacore:left-0 novacore:opacity-0',
        )}
      >
        {text}
      </span>
      {showsLetters && (
        <Letters
          from={settled}
          to={text}
          wrap={wrap}
          rootRef={rootRef}
          textRef={textRef}
          onTooLong={() => setIsTooLong(true)}
        />
      )}
      {isMorphing && isTooLong && <Crossfade key={text} from={settled} textRef={textRef} />}
    </span>
  );
}

/** Props of {@link MorphIcon}. */
export type MorphIconProps = {
  /** Which icon this is. A change of the key swaps the icon. */
  iconKey: string;
  /** The icon. */
  children: ReactNode;
  /** Animates the first icon too. By default it just appears, so what is already on screen does not flash on a reload. */
  animateFirst?: boolean;
  /** Classes of the container. */
  className?: string;
};

/**
 * An icon that swaps when its key changes: in the pixel look a mark with `data-px` pixels (`DrawnCheck`, `DrawnCross`, or
 * an icon of `@tuwaio/nova-icons` with `motion="assemble"`) assembles from the pixels of the mark before it (such as
 * `QuasarLoader`); in the classic look it swaps with a small pop. With `prefers-reduced-motion` the icon just changes.
 *
 * @param props - See {@link MorphIconProps}.
 * @returns The icon.
 */
export function MorphIcon({ iconKey, children, animateFirst = false, className }: MorphIconProps) {
  const { look } = useNovaIcons();
  const reduceMotion = useReducedMotion();
  const box = useRef<HTMLSpanElement>(null);
  const shown = useRef<{ key: string; pixels: Point[] } | null>(null);
  const [firstKey] = useState(iconKey);
  const [hasChanged, setHasChanged] = useState(false);
  if (!hasChanged && iconKey !== firstKey) {
    setHasChanged(true);
  }

  useLayoutEffect(() => {
    if (look !== 'pixel') {
      shown.current = null;
      return;
    }
    const frame = box.current;
    const svg = frame?.querySelector('svg') ?? null;
    const area = frame?.getBoundingClientRect();
    const before = shown.current;
    if (svg && area && !reduceMotion && before && before.key !== iconKey) {
      flyFrom(svg, area, before.pixels);
    }
    shown.current = { key: iconKey, pixels: svg && area ? pixelsOf(svg, area) : [] };
  }, [iconKey, look, reduceMotion]);

  const isInitial = !hasChanged && iconKey === firstKey;
  const presence = useMemo(
    () => ({
      id: 'morph-icon',
      initial: animateFirst || !isInitial ? undefined : (false as const),
      isPresent: true,
      onExitComplete: () => {},
      register: () => () => {},
    }),
    [animateFirst, isInitial],
  );

  if (look === 'pixel') {
    return (
      <span ref={box} className={cn('novacore:relative novacore:inline-flex novacore:shrink-0', className)}>
        <PresenceContext.Provider value={presence}>
          <span key={iconKey} className="novacore:inline-flex">
            {children}
          </span>
        </PresenceContext.Provider>
      </span>
    );
  }

  const hidden = reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 };
  const transition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 26, opacity: { duration: 0.15 } };

  return (
    <span className={cn('novacore:relative novacore:inline-flex novacore:shrink-0', className)}>
      <AnimatePresence initial={animateFirst} mode="popLayout">
        <motion.span
          key={iconKey}
          className="novacore:inline-flex"
          initial={hidden}
          animate={{ opacity: 1, scale: 1 }}
          exit={hidden}
          transition={transition}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
