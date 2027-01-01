/**
 * @file The peer ranges of the icon libraries start where the generated list of icons does. An older version may lack some
 * of the icons, and then an app installs without a word and its build does not find a file, or shows `?` for every wallet.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { peerDependencies } = JSON.parse(read('../package.json')) as { peerDependencies: Record<string, string> };

describe('the icon libraries nova-core asks for', () => {
  it.each([
    ['@web3icons/react', (from: string) => `^${from}`, (from: string) => `4.x from ${from}`],
    ['@web3icons/common', (from: string) => `>=${from} <1`, (from: string) => `0.x from ${from}`],
  ])('%s is no older than the one the list of icons was made from', (name, range, words) => {
    const madeFrom = read('./utils/web3IconImports.ts')
      .split(`\`${name}\` `)[1]
      ?.match(/^\d+\.\d+\.\d+/)?.[0];
    expect(madeFrom).toBeDefined();
    expect(peerDependencies[name]).toBe(range(madeFrom!));
    expect(read('../README.md')).toContain(`\`${name}\` (${words(madeFrom!)})`);
  });
});
