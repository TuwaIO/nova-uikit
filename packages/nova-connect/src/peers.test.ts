import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

// nova-connect draws through the icon set of nova-core (NovaSetIcon, useNovaIcons, NovaIconsProvider, `still` of the drawn
// marks), first released in nova-core 0.14: a peer range that lets 0.13 in installs a nova-core without them, and the build of
// the app fails on the missing exports
/** The lowest version a range such as `>=0.14` or `^1.0.0` lets in, as one number: 14 for 0.14, 1000 for 1.0.0. */
const lowest = (range = '') => {
  const [, major, minor] = /^(?:>=|\^)(\d+)\.(\d+)/.exec(range) ?? [];
  return Number(major) * 1000 + Number(minor);
};

describe('the peer dependencies of nova-connect and nova-transactions', () => {
  it.each(['nova-connect', 'nova-transactions'])('%s asks for the nova-core with the icon set', (name) => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, `../../${name}/package.json`), 'utf8')) as {
      peerDependencies: Record<string, string>;
    };
    expect(lowest(pkg.peerDependencies['@tuwaio/nova-core'])).toBeGreaterThanOrEqual(14);
    const readme = readFileSync(path.resolve(__dirname, `../../${name}/README.md`), 'utf8');
    for (const [, range] of readme.matchAll(/`@tuwaio\/nova-core` \(((?:>=|\^)[\d.]+)/g)) {
      expect(lowest(range)).toBeGreaterThanOrEqual(14);
    }
  });

  // The connected modal imports nova-transactions, and a bundler asks for it when the app is built; the published types
  // import pulsar-core. Marked as optional, an app without them got no warning when it was installed, and a failed build
  it('requires @tuwaio/pulsar-core and @tuwaio/nova-transactions of an app with nova-connect', () => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as {
      peerDependenciesMeta: Record<string, { optional?: boolean }>;
    };
    expect(pkg.peerDependenciesMeta['@tuwaio/pulsar-core']).toEqual({ optional: false });
    expect(pkg.peerDependenciesMeta['@tuwaio/nova-transactions']).toEqual({ optional: false });
  });

  it.each(['nova-icons', 'nova-core', 'nova-transactions', 'nova-connect'])('%s declares engines.node >=22', (name) => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, `../../${name}/package.json`), 'utf8')) as {
      engines?: { node?: string };
    };
    expect(pkg.engines).toEqual({ node: '>=22' });
  });

  it('has no stale TODO comment on the inlined tw-animate-css import in nova-connect', () => {
    const css = readFileSync(path.resolve(__dirname, './styles/app.css'), 'utf8');
    expect(css).toContain("@import 'tw-animate-css';");
    expect(css).not.toMatch(/TODO/i);
  });
});
