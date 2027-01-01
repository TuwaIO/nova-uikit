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

/**
 * Geist Mono draws the letters of every language at every weight. The font behind it in the stack is a serif one, whose letters
 * are not of one width: a letter Geist Mono does not draw changes the width of its line.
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
    await waitFor(async () => {
      await document.fonts.ready;
      const wrong = lines.filter((line) => {
        const { fontSize } = getComputedStyle(line);
        // Any letter of Geist Mono is 0.6 of its size wide
        const width = 0.6 * Number.parseFloat(fontSize) * (line.textContent ?? '').length;
        return Math.abs(line.getBoundingClientRect().width - width) > 1;
      });
      await expect(wrong.map((line) => `${line.style.fontWeight} ${line.textContent}`)).toEqual([]);
    });
  },
};
