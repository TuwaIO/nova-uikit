import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const fonts = readFileSync(new URL('./fonts.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The alphabets a family has at each weight it is declared for, by the names of the files: `latin`, `cyrillic-ext`. */
const alphabetsOf = (family: string) => {
  const weights: Record<string, string[]> = {};
  for (const [, face = ''] of fonts.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    if (!face.includes(`font-family: '${family}';`)) continue;
    const weight = /font-weight:\s*([^;]+);/.exec(face)?.[1] ?? 'none';
    const alphabet = /\/geist-(?:mono-)?((?:latin|cyrillic)(?:-ext)?)-/.exec(face)?.[1] ?? face;
    weights[weight] = [...(weights[weight] ?? []), alphabet].sort();
  }
  return weights;
};

// Chrome picks the declared weight that fits a text and draws it in the faces of that weight alone: a letter they do not have
// stands in a font of the system. The Ukrainian letters of Geist Mono were declared once, for 100 to 800, and the Latin ones at
// 400, 500 and 700: a Ukrainian heading was never in Geist Mono there, and neither was an English one at 600
describe('the fonts of Nova', () => {
  it('have every alphabet of Geist Mono at every weight it is declared for', () => {
    const whole = ['cyrillic', 'cyrillic-ext', 'latin'];
    expect(alphabetsOf('Geist Mono')).toEqual({ 400: whole, 500: whole, 700: whole });
  });

  it('have every alphabet of Geist in the one range of its weights', () => {
    expect(alphabetsOf('Geist')).toEqual({ '100 900': ['cyrillic', 'cyrillic-ext', 'latin', 'latin-ext'] });
  });
});
