import { createPixelIcon } from '../pixelIcon';

/**
 * A screen, half of it lit: the theme of the system, light or dark as the device is. An icon of TUWA, not of
 * Heroicons. A Nova icon on a 16 × 16 pixel grid, in `@tuwaio/nova-icons/tuwa` and the main entry.
 *
 * @param props - The props of the SVG element, `title` to name it for a screen reader, `motion` to play a motion once
 * (`NovaIconProps`).
 */
// prettier-ignore
export const SystemThemeIcon = /* @__PURE__ */ createPixelIcon('SystemThemeIcon', [
  '................',
  '.##############.',
  '.##############.',
  '.##ooooo.....##.',
  '.##ooooo.....##.',
  '.##ooooo.....##.',
  '.##ooooo.....##.',
  '.##ooooo.....##.',
  '.##############.',
  '.##############.',
  '......####......',
  '......####......',
  '...##########...',
  '...##########...',
  '................',
  '................',
]);
