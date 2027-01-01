import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { NOVA_OUTLINE_ICONS, NOVA_SOLID_ICONS } from '../hooks/useNovaIcons';
import { membersOf, namesOf, unknownThemeVariables } from './sources';

const example = path.join(__dirname, 'example');
const src = path.resolve(__dirname, '..');

describe('the checks of the sources', { timeout: 60_000 }, () => {
  it('name the options that nothing applies, and not what lies in them', () => {
    const unread = membersOf(example, /Customization$/).filter(({ isRead }) => !isRead);

    expect(namesOf(unread)).toEqual(['CardCustomization.classNames.title', 'CardCustomization.config']);
  });

  it('tell a prop that is given to a part from one that nobody knows', () => {
    const props = membersOf(example, /Props$/);

    expect(namesOf(props.filter(({ isRead }) => !isRead))).toEqual(['CardIconProps.tone', 'CardIconProps.lostProp']);
    expect(namesOf(props.filter(({ isRead, isGiven }) => !isRead && !isGiven))).toEqual(['CardIconProps.lostProp']);
  });

  it('name the labels that nothing shows', () => {
    const labels = membersOf(example, /^CardLabels$/);

    expect(namesOf(labels.filter(({ isRead }) => !isRead))).toEqual(['CardLabels.close', 'CardLabels.lostLabel']);
    expect(namesOf(labels.filter(({ isRead, isNamed }) => !isRead && !isNamed))).toEqual(['CardLabels.lostLabel']);
    expect(namesOf(labels.filter(({ isOptional }) => isOptional))).toEqual(['CardLabels.hint']);
  });

  it('name the variables that no theme has, unless the source has a fallback', () => {
    expect(unknownThemeVariables(example)).toEqual(['--tuwa-lost in Card.tsx']);
  });

  it('leave out the exceptions, and name one that is needed no more', () => {
    const unread = membersOf(example, /Customization$/).filter(({ isRead }) => !isRead);

    expect(namesOf(unread, ['CardCustomization.classNames.title', 'CardCustomization.config'])).toEqual([]);
    expect(
      namesOf(unread, ['CardCustomization.classNames', 'CardCustomization.config', 'CardCustomization.gone']),
    ).toEqual(['CardCustomization.gone is no exception any more']);
  });
});

describe('nova-core', { timeout: 60_000 }, () => {
  it('has no prop that nothing reads and nothing gives', () => {
    expect(
      namesOf(membersOf(src, /Props$/).filter((prop) => !prop.isRead && !prop.isGiven && !prop.isHandedOn)),
    ).toEqual([]);
  });

  it('has every theme variable that its components read', () => {
    expect(unknownThemeVariables(src)).toEqual([]);
  });

  // An app with a full set of its own stops compiling when an icon comes or goes, and a window that draws a missing one
  // fails: a new icon goes to `NOVA_EXTRA_OUTLINE_ICONS`
  it('asks a set for the icons of version 1.0', () => {
    expect([NOVA_OUTLINE_ICONS.length, NOVA_SOLID_ICONS.length]).toEqual([17, 8]);
  });
});
