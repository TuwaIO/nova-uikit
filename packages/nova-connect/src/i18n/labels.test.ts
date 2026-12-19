import { describe, expect, it } from 'vitest';

import { germanLabels } from './de';
import { defaultLabels } from './en';
import { spanishLabels } from './es';
import { italianLabels } from './it';
import type { NovaConnectLabels } from './types';
import { ukrainianLabels } from './ua';
import { chineseLabels } from './zh';

const translations: [string, NovaConnectLabels][] = [
  ['Ukrainian', ukrainianLabels],
  ['Chinese', chineseLabels],
  // A German, Spanish or Italian checkout of Nova Payments opened Nova's connect modal in English
  ['German', germanLabels],
  ['Spanish', spanishLabels],
  ['Italian', italianLabels],
];

/** The placeholders of a label, in braces: the components replace them, so a translation keeps every one. */
const placeholdersOf = (label: string) => [...label.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe('nova-connect i18n labels', () => {
  it.each(translations)('%s has the keys of the English dictionary', (_, labels) => {
    expect(Object.keys(labels).sort()).toEqual(Object.keys(defaultLabels).sort());
  });

  it.each(translations)('%s has non-empty strings for all labels', (language, labels) => {
    for (const [key, value] of Object.entries(labels)) {
      expect(typeof value, `${language} ${key} should be a string`).toBe('string');
      expect(value.trim().length, `${language} ${key} should not be empty`).toBeGreaterThan(0);
    }
  });

  // Ukrainian capitalizes a sentence, not its words, and a network of wallets is a "мережа": "ланцюг" is a chain of links
  it('Ukrainian is written as Ukrainian writes it', () => {
    for (const [key, label] of Object.entries(ukrainianLabels)) {
      expect(label, key).not.toMatch(/ланцюг/i);
      for (const sentence of label.split(/[.!?:]\s+/)) {
        const capitalized = sentence
          .split(/\s+/)
          .slice(1)
          .filter((word) => /^[А-ЯЄІЇҐ][а-яєіїґ]/.test(word));
        expect(
          capitalized.filter((word) => word !== 'Інтернету'),
          key,
        ).toEqual([]);
      }
    }
  });

  it.each(translations)('%s keeps the placeholders of every English label', (language, labels) => {
    for (const [key, english] of Object.entries(defaultLabels)) {
      const translated = labels[key as keyof NovaConnectLabels];
      expect(placeholdersOf(translated), `${language} ${key}`).toEqual(placeholdersOf(english));
    }
  });

  it('keeps the Solana view-only impersonation notice concise and plain across en, uk, and zh-CN', () => {
    for (const notice of [
      defaultLabels.solanaImpersonateReadOnlyNotice,
      ukrainianLabels.solanaImpersonateReadOnlyNotice,
      chineseLabels.solanaImpersonateReadOnlyNotice,
    ]) {
      expect(notice).not.toContain('!');
      expect(notice).not.toContain('！');
    }
    // Guard against non-Ukrainian Cyrillic letters and disallowed wording in Ukrainian labels
    const disallowedUkrainianPattern =
      /\u0440\u0443\u0448\u0456\u0439|\u043e\u0431\u0440\u0430\u0442\u0438|[\u044b\u044d\u044a\u0451]/i;
    expect(ukrainianLabels.solanaImpersonateReadOnlyNotice).not.toMatch(disallowedUkrainianPattern);
    expect(ukrainianLabels.solanaAddressPlaceholder).not.toMatch(disallowedUkrainianPattern);
  });

  // WCAG 2.5.3 Label in Name: the visible text of the Back button must appear in its aria-label in every locale
  it.each([['English', defaultLabels] as [string, NovaConnectLabels], ...translations])(
    '%s includes the visible back label inside backToPreviousStep',
    (_, labels) => {
      expect(labels.backToPreviousStep.toLowerCase()).toContain(labels.back.toLowerCase());
    },
  );
});
