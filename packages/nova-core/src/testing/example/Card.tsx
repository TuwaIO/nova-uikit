/**
 * @file A component with one of each: what `../sources.ts` has to report, and what it has to leave alone.
 */

import type { ComponentType } from 'react';

export type CardIconProps = {
  size: number;
  /** Given to every icon, and read by none of ours. */
  tone: string;
  /** Neither read nor given. */
  lostProp?: string;
};

export type CardCustomization = {
  components?: { Icon?: ComponentType<CardIconProps> };
  classNames?: {
    container?: () => string;
    /** Not applied, although `CardLabels` has a `title` that is shown. */
    title?: () => string;
  };
  /** Not applied, with everything in it. */
  config?: { isFlat?: boolean };
};

export type CardLabels = {
  title: string;
  /** Shown through `texts`, which has lost the type. */
  close: string;
  /** Shown nowhere. */
  lostLabel: string;
  /** May be left out. */
  hint?: string;
};

const DefaultIcon = ({ size }: CardIconProps) => <svg width={size} height={size} />;

export function Card({ customization, labels }: { customization?: CardCustomization; labels: CardLabels }) {
  const { Icon = DefaultIcon } = customization?.components ?? {};
  const texts: Record<string, string> = { ...labels };

  return (
    <div
      className={customization?.classNames?.container?.() ?? 'text-[var(--tuwa-text-primary)] bg-[var(--tuwa-lost)]'}
    >
      <Icon size={16} tone="var(--tuwa-tone, currentColor)" />
      {labels.title}
      {labels.hint}
      <button type="button">{texts.close}</button>
    </div>
  );
}
