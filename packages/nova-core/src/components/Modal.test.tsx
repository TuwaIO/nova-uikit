import * as DialogPrimitive from '@radix-ui/react-dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { play, effects, insertions } = vi.hoisted(() => ({
  play: vi.fn(),
  effects: [] as Array<() => void | (() => void)>,
  insertions: [] as Array<() => void | (() => void)>,
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: (effect: () => void | (() => void)) => {
    effects.push(effect);
  },
  useInsertionEffect: (effect: () => void | (() => void)) => {
    insertions.push(effect);
  },
}));

vi.mock('../hooks/useNovaSounds', () => ({ useNovaSounds: () => play }));

import { watchDialogFrameHeight } from './dialogFrameHeight';
import { DialogContent, isInsideToast } from './Modal';

type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

// Every element of a rendered tree (without rendering the child components)
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

const isDialogSounds = (element: Element | null | undefined) =>
  (element?.type as { name?: string } | undefined)?.name === 'DialogSounds';

describe('DialogContent', () => {
  afterEach(() => vi.unstubAllGlobals());

  // A dialog opens and closes with a muffled sound. `DialogContent` itself stays mounted with the `Dialog`: an
  // effect of its own ran once, with the page, and no dialog made a sound
  it('plays a sound when it opens and another when it closes, from what Radix mounts only while it is open', () => {
    const render = (DialogContent as unknown as { render: (props: object, ref: null) => unknown }).render;
    const tree = elements(render({ children: 'content' }, null));
    const content = tree.find((element) =>
      [element.props.children].flat().some((child) => isDialogSounds(child as Element)),
    );
    expect(content?.type).toBe(DialogPrimitive.Content);

    effects.length = 0;
    play.mockClear();
    (elements(content?.props.children).find(isDialogSounds)?.type as () => unknown)();

    const cleanups = effects.map((effect) => effect());
    expect(play).toHaveBeenCalledExactlyOnceWith('modalOpen');

    cleanups.forEach((cleanup) => cleanup?.());
    expect(play).toHaveBeenLastCalledWith('modalClose');
  });

  // Radix asks where the focus goes only when nothing inside has it yet: a field with `autoFocus` takes it first, the opener
  // was never noted, and after the password window of an app the keyboard started from the top of the page again
  it('gives the focus back to what opened it, also when a field of it took the focus by itself', () => {
    class FakeElement {
      isConnected = true;
      focus = vi.fn();
    }
    const opener = new FakeElement();
    const body = new FakeElement();
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('document', { activeElement: opener, body });
    const render = (DialogContent as unknown as { render: (props: object, ref: null) => unknown }).render;
    const open = (props: object = {}) => {
      insertions.length = 0;
      const content = elements(render({ children: 'content', ...props }, null)).find(
        (element) => element.type === DialogPrimitive.Content,
      )!;
      // What Radix mounts only while the dialog is open, not `DialogContent`, which stays mounted with the `Dialog`
      for (const { type, props: own } of elements(content.props.children)) {
        if (typeof type === 'function' && type.name === 'OpenerNote') (type as (value: object) => unknown)(own);
      }
      // Before any field of the dialog takes the focus: React focuses `autoFocus` after the insertion effects
      insertions.forEach((effect) => effect());
      return content.props as { onCloseAutoFocus: (event: object) => void };
    };
    const close = (content: ReturnType<typeof open>, prevented = false) => {
      const event = { defaultPrevented: prevented, preventDefault: vi.fn() };
      content.onCloseAutoFocus(event);
      return event;
    };

    const content = open();
    vi.stubGlobal('document', { activeElement: new FakeElement(), body });
    expect(close(content).preventDefault).toHaveBeenCalledOnce();
    expect(opener.focus).toHaveBeenCalledOnce();

    // Opened by nothing (with the page), taken over by the app, or the opener is gone: Radix's own answer stands
    vi.stubGlobal('document', { activeElement: body, body });
    expect(close(open()).preventDefault).not.toHaveBeenCalled();
    vi.stubGlobal('document', { activeElement: opener, body });
    expect(close(open(), true).preventDefault).not.toHaveBeenCalled();
    const gone = open();
    opener.isConnected = false;
    expect(close(gone).preventDefault).not.toHaveBeenCalled();
    expect(opener.focus).toHaveBeenCalledOnce();
  });

  it('never scales its frame with a layout animation (the scale left an empty band under shrinking content)', () => {
    const render = (DialogContent as unknown as { render: (props: object, ref: null) => unknown }).render;
    const tree = render({ children: 'content' }, null);

    expect(elements(tree).filter((element) => 'layout' in element.props)).toEqual([]);
    expect(elements(tree).some((element) => element.props.children === 'content')).toBe(true);
  });
});

describe('isInsideToast', () => {
  // A press on a toast closed the dialog under it, or opened the leave question of a checkout
  it('tells a toast from the rest of the page', () => {
    expect(isInsideToast({ closest: (selector: string) => (selector === '.Toastify' ? {} : null) } as never)).toBe(
      true,
    );
    expect(isInsideToast({ closest: () => null } as never)).toBe(false);
    expect(isInsideToast(null)).toBe(false);
    expect(isInsideToast({} as never)).toBe(false);
  });
});

describe('watchDialogFrameHeight', () => {
  type Animation = {
    cancel: ReturnType<typeof vi.fn>;
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    playState: AnimationPlayState;
    /** The style of its own the frame had as the animation began. */
    styled: string | undefined;
    onfinish?: () => void;
  };

  const setup = ({ reduceMotion = false } = {}) => {
    let report: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduceMotion }) });
    const animations: Animation[] = [];
    const styles: Record<string, string> = {};
    const frame = {
      offsetHeight: 0,
      style: {
        setProperty: (name: string, value: string) => (styles[name] = value),
        removeProperty: (name: string) => delete styles[name],
      },
      animate: vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
        const styled = styles['will-change'];
        const animation: Animation = { cancel: vi.fn(), keyframes, options, playState: 'running', styled };
        animations.push(animation);
        return animation;
      }),
    };
    const content = { offsetHeight: 400 };
    const stop = watchDialogFrameHeight({
      frame: frame as unknown as HTMLElement,
      content: content as unknown as HTMLElement,
    });
    // A real observer reports the first size when it starts observing
    report();
    const resize = (height: number) => {
      content.offsetHeight = height;
      report();
    };
    return { frame, styles, animations, resize, stop, disconnect };
  };

  afterEach(() => vi.unstubAllGlobals());

  it('does not animate the first size (the dialog has its own opening animation)', () => {
    const { frame } = setup();
    expect(frame.animate).not.toHaveBeenCalled();
  });

  it('follows shrinking content at once: no frame ever shows a frame taller than its content', () => {
    const { frame, resize } = setup();
    resize(240);
    expect(frame.animate).not.toHaveBeenCalled();
  });

  it('grows the height of the frame, which clips the content until it is fully shown', () => {
    const { animations, resize } = setup();
    resize(520);
    expect(animations).toHaveLength(1);
    expect(animations[0].keyframes).toEqual([{ height: '400px' }, { height: '520px' }]);
    expect(animations[0].options.duration).toBe(200);
  });

  it('continues a growth from the current height, and a shrink during a growth stops it', () => {
    const { frame, animations, resize } = setup();
    resize(520);
    // The frame is 450 px high when the content grows again
    frame.offsetHeight = 450;
    resize(600);
    expect(animations[0].cancel).toHaveBeenCalled();
    expect(animations[1].keyframes).toEqual([{ height: '450px' }, { height: '600px' }]);

    // The frame is 500 px high when the content shrinks to 300 px: the frame takes its height at once
    frame.offsetHeight = 500;
    resize(300);
    expect(animations[1].cancel).toHaveBeenCalled();
    expect(animations).toHaveLength(2);
  });

  it('grows again from the previous height when the last growth has finished but its finish event is not handled yet', () => {
    const { frame, animations, resize } = setup();
    resize(520);
    animations[0].playState = 'finished';
    // Without its animation the frame already has the height of the new content when the observer reports
    frame.offsetHeight = 600;
    resize(600);
    expect(animations).toHaveLength(2);
    expect(animations[1].keyframes).toEqual([{ height: '520px' }, { height: '600px' }]);
  });

  it('does not animate with reduced motion', () => {
    const { frame, resize } = setup({ reduceMotion: true });
    resize(520);
    expect(frame.animate).not.toHaveBeenCalled();
  });

  it('stops observing and cancels a running growth when stopped', () => {
    const { animations, resize, stop, disconnect } = setup();
    resize(520);
    stop();
    expect(disconnect).toHaveBeenCalled();
    expect(animations[0].cancel).toHaveBeenCalled();
  });

  // Chrome keeps the style an element had as it was animated, and gives it back with the next animation once the object of the
  // first is collected: a payment window that had been under the window of a wallet kept `pointer-events: none` for good, and
  // no button of it took a press. A style the element gets by itself has Chrome work its style out anew
  it('gives the frame a style of its own before each growth, and takes it off at the end', () => {
    const { styles, animations, resize } = setup();
    resize(520);
    expect(animations[0].styled).toBe('height');
    animations[0].onfinish?.();
    expect(styles).toEqual({});
    resize(522);
    expect(animations[1].styled).toBe('height');
    animations[1].onfinish?.();
    expect(styles).toEqual({});
  });

  it('keeps that style through a growth another one cuts short, whose end may still be reported', () => {
    const { styles, animations, resize } = setup();
    resize(520);
    resize(600);
    animations[0].onfinish?.();
    expect(animations[1].styled).toBe('height');
    expect(styles).toEqual({ 'will-change': 'height' });
    animations[1].onfinish?.();
    expect(styles).toEqual({});
  });

  it('leaves nothing of it when the content shrinks, or the dialog closes, during a growth', () => {
    const shrinks = setup();
    shrinks.resize(520);
    // The height on screen as the content shrinks
    shrinks.frame.offsetHeight = 500;
    shrinks.resize(300);
    expect(shrinks.styles).toEqual({});
    const closes = setup();
    closes.resize(520);
    closes.stop();
    expect(closes.styles).toEqual({});
  });

  it('does nothing without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const frame = { offsetHeight: 0, animate: vi.fn() };
    expect(() =>
      watchDialogFrameHeight({
        frame: frame as unknown as HTMLElement,
        content: { offsetHeight: 1 } as unknown as HTMLElement,
      })(),
    ).not.toThrow();
  });
});
