import { createPixelIcon } from '../pixelIcon';

/**
 * A window of two panes, the order and the payment, its button lit: the checkout of Payments. An icon of TUWA, not of
 * Heroicons. A Nova icon on a 16 × 16 pixel grid, in `@tuwaio/nova-icons/tuwa` and the main entry.
 *
 * @param props - The props of the SVG element, `title` to name it for a screen reader, `motion` to play a motion once
 * (`NovaIconProps`).
 */
// prettier-ignore
export const CheckoutIcon = /* @__PURE__ */ createPixelIcon('CheckoutIcon', [
  '................',
  '.##############.',
  '.##############.',
  '.##....##....##.',
  '.##.##.##.##.##.',
  '.##....##....##.',
  '.##.##.##.##.##.',
  '.##....##....##.',
  '.##.##.##....##.',
  '.##....##....##.',
  '.##....##oooo##.',
  '.##....##oooo##.',
  '.##############.',
  '.##############.',
  '................',
  '................',
]);
