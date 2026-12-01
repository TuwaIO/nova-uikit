import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(packageRoot, '..', '..');

/** The folders of font files: the package's, which the build copies whole into dist/fonts, and the docs site's. */
const FONT_FOLDERS: [string, string][] = [
  ['the package', path.join(packageRoot, 'src', 'styles', 'fonts')],
  ['the docs site', path.join(repoRoot, 'apps', 'docs', 'public', 'fonts')],
];

/** The tags a WOFF2 table directory names by their index (WOFF File Format 2.0, 5.1). */
// prettier-ignore
const KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ',
  'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS',
  'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc',
  'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop',
  'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

/** The tables of a WOFF2 font: its table directory, then one Brotli stream of every table in the order it names. */
function woff2Tables(file: string): Map<string, Buffer> {
  const font = readFileSync(file);
  expect(font.toString('latin1', 0, 4), file).toBe('wOF2');
  const count = font.readUInt16BE(12);
  const compressed = font.readUInt32BE(20);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = font[at++];
      value = value * 128 + (byte & 127);
      if (!(byte & 128)) return value;
    }
    throw new Error(`${file}: a length of more than five bytes`);
  };
  const directory: { tag: string; length: number }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = font[at++];
    let tag = KNOWN_TAGS[flags & 63];
    if ((flags & 63) === 63) {
      tag = font.toString('latin1', at, at + 4);
      at += 4;
    }
    const original = base128();
    // glyf and loca are transformed at version 0, hmtx at version 1: the stream holds their transformed length
    const transformed = (['glyf', 'loca'].includes(tag) && flags >> 6 === 0) || (tag === 'hmtx' && flags >> 6 === 1);
    directory.push({ tag, length: transformed ? base128() : original });
  }
  const data = brotliDecompressSync(font.subarray(at, at + compressed));
  const tables = new Map<string, Buffer>();
  let offset = 0;
  for (const { tag, length } of directory) {
    tables.set(tag, data.subarray(offset, offset + length));
    offset += length;
  }
  return tables;
}

/** The copyright (name 0) and the family (name 16, else 1) a font states, from the records of its name table. */
function fontNames(file: string): { copyright: string | null; family: string | null } {
  const name = woff2Tables(file).get('name')!;
  const records = new Map<number, string>();
  const strings = name.readUInt16BE(4);
  for (let i = 0; i < name.readUInt16BE(2); i++) {
    const record = 6 + i * 12;
    const platform = name.readUInt16BE(record);
    const id = name.readUInt16BE(record + 6);
    const raw = Buffer.from(
      name.subarray(strings + name.readUInt16BE(record + 10)).subarray(0, name.readUInt16BE(record + 8)),
    );
    // The strings of the Unicode and Windows platforms are UTF-16BE; a Macintosh one is a byte per letter
    if (!records.has(id)) records.set(id, platform === 1 ? raw.toString('latin1') : raw.swap16().toString('utf16le'));
  }
  return { copyright: records.get(0) ?? null, family: records.get(16) ?? records.get(1) ?? null };
}

/** The authors a copyright names: `The JetBrains Mono Project Authors`. */
const authorsOf = (copyright: string) => /^Copyright \d{4}(?:-\d{4})? (The .+? Project Authors)\b/.exec(copyright)?.[1];

// A converter of web fonts wrote something else into the copyright of the Latin files of Geist Mono ("No tail a"):
// such a font is known by its family
const AUTHORS_OF_FAMILY: Record<string, string> = {
  Geist: 'The Geist Project Authors',
  'Geist Mono': 'The Geist Project Authors',
};

/** What the whole text of the SIL Open Font License 1.1 holds, past its first notice. */
const OFL_PARTS = [
  'SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007',
  'PREAMBLE',
  'DEFINITIONS',
  'PERMISSION & CONDITIONS',
  'TERMINATION',
  'DISCLAIMER',
];

const licencesIn = (folder: string) =>
  readdirSync(folder)
    .filter((file) => /^OFL-.+\.txt$/.test(file))
    .map((file) => ({ file, text: readFileSync(path.join(folder, file), 'utf8') }));

// The Cyrillic of nova-core's Geist Mono is JetBrains Mono: the package shipped its files with the licence of Geist
// alone, and the docs site with a pointer to the OFL instead of its text. The OFL asks every copy of a font for its
// copyright and the license
describe('the licences of the fonts', () => {
  it.each(FONT_FOLDERS)('stand beside the fonts of %s, the whole OFL under the copyright of each font', (_, folder) => {
    const licences = licencesIn(folder);
    const fonts = readdirSync(folder).filter((file) => file.endsWith('.woff2'));
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      const { copyright, family } = fontNames(path.join(folder, font));
      const authors = authorsOf(copyright ?? '') ?? AUTHORS_OF_FAMILY[family ?? ''];
      expect(authors, `${font}: ${copyright} (${family})`).toBeDefined();
      const licence = licences.find(({ text }) => authorsOf(text.split('\n')[0]) === authors);
      expect(licence?.file, `${font}: the licence of ${authors}`).toBeDefined();
    }
    // Each licence: its copyright on the first line, then the whole text of the OFL, the same in every one
    const body = (text: string) => text.slice(text.indexOf('This Font Software is licensed'));
    for (const { file, text } of licences) {
      expect(authorsOf(text.split('\n')[0]), file).toBeDefined();
      for (const part of OFL_PARTS) expect(text, `${file}: ${part}`).toContain(part);
      expect(body(text), file).toBe(body(licences[0].text));
    }
  });

  it('ship in the package: the build copies the fonts with their licences, and the NOTICE names each licence', () => {
    const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
      files: string[];
      scripts: { build: string };
    };
    expect(manifest.files).toContain('dist');
    expect(manifest.files).toContain('NOTICE');
    expect(manifest.scripts.build).toContain('cp -R ./src/styles/fonts ./dist/fonts');
    const notice = readFileSync(path.join(packageRoot, 'NOTICE'), 'utf8');
    for (const { file } of licencesIn(FONT_FOLDERS[0][1])) expect(notice).toContain(`dist/fonts/${file}`);
  });
});
