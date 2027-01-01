import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';

/** The weights that Nova and its hosts write in, and the letters of its languages, with the signs of an address and an invoice. */
const WEIGHTS = [400, 500, 600, 700, 800];
const SAMPLES = ['Wallet 0x5A3f', 'Гаманець їжака', 'Рахунок № 7, ґанок є'];

const meta: Meta = {
  title: 'Nova Core/Fonts',
  // For the tests alone: it shows nothing a page of the docs needs
  tags: ['!dev', '!autodocs'],
};

export default meta;

/** How wide every letter of a line is drawn. */
const letterWidths = (line: Element) =>
  Array.from(line.textContent ?? '', (_, at) => {
    const letter = document.createRange();
    letter.setStart(line.firstChild!, at);
    letter.setEnd(line.firstChild!, at + 1);
    return letter.getBoundingClientRect().width;
  });

/**
 * Geist Mono draws the letters of every language at every weight. The font behind it in the stack is a serif one, whose letters
 * are not of one width: a letter Geist Mono does not draw stands out in its line. The letters are compared with each other, not
 * with 0.6 of the font size: Chrome on Linux draws every letter a whole number of pixels wide.
 */
export const GeistMono: StoryObj = {
  render: () => (
    <div className="flex flex-col items-start gap-2 text-2xl text-[var(--tuwa-text-primary)]">
      {WEIGHTS.flatMap((weight) =>
        SAMPLES.map((sample) => (
          <span key={`${weight} ${sample}`} style={{ fontFamily: "'Geist Mono', serif", fontWeight: weight }}>
            {sample}
          </span>
        )),
      )}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const lines = [...canvasElement.querySelectorAll('span')];
    await expect(lines).toHaveLength(WEIGHTS.length * SAMPLES.length);
    await waitFor(
      async () => {
        await document.fonts.ready;
        const wrong = lines.filter((line) => {
          const widths = letterWidths(line);
          return Math.max(...widths) - Math.min(...widths) > 1;
        });
        await expect(wrong.map((line) => `${line.style.fontWeight} ${line.textContent}`)).toEqual([]);
        // The files of the font are first asked for here, and a busy runner takes its time
      },
      { timeout: 5_000 },
    );
  },
};
