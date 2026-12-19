import { createPixelIcon } from '../pixelIcon';

/**
 * A shield with a lit tick: a payment checked on-chain. An icon of TUWA, not of Heroicons. A Nova icon on a 16 × 16
 * pixel grid, in `@tuwaio/nova-icons/tuwa` and the main entry.
 *
 * @param props - The props of the SVG element, `title` to name it for a screen reader, `motion` to play a motion once
 * (`NovaIconProps`).
 */
// prettier-ignore
export const PaymentCheckIcon = /* @__PURE__ */ createPixelIcon('PaymentCheckIcon', [
  '................',
  '......####......',
  '...####..####...',
  '..###......###..',
  '..##........##..',
  '..##......o.##..',
  '..##.....oo.##..',
  '..##.o..oo..##..',
  '..##.oooo...##..',
  '..##..oo....##..',
  '..###......###..',
  '...###....###...',
  '....###..###....',
  '.....######.....',
  '.......##.......',
  '................',
]);
