import { describe, expect, it } from 'vitest';

import { safeHttpUrl } from './safeHttpUrl';

describe('safeHttpUrl', () => {
  it.each([
    ['https://example.com', 'https://example.com/'],
    ['https://example.com/terms', 'https://example.com/terms'],
    ['http://localhost:3000/tx/0xabc?tab=1#top', 'http://localhost:3000/tx/0xabc?tab=1#top'],
    ['  https://etherscan.io/address/0x123  ', 'https://etherscan.io/address/0x123'],
    ['HTTPS://Example.COM/Path', 'https://example.com/Path'],
  ])('accepts explicit http(s) URL %j', (input, expected) => {
    expect(safeHttpUrl(input)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    '',
    '   ',
    '#',
    '/terms',
    '../relative',
    '//evil.example/path',
    'javascript:alert(1)',
    '  JaVaScRiPt:alert(1)  ',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>1</script>',
    'vbscript:msgbox(1)',
    'blob:https://example.com/550e8400-e29b-41d4-a716-446655440000',
    'file:///etc/passwd',
    'not a url',
  ])('rejects unsafe or non-http(s) value %j', (input) => {
    expect(safeHttpUrl(input)).toBeUndefined();
  });
});
