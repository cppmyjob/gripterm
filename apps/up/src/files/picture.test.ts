import { describe, expect, it } from 'vitest';
import { pictureIn } from './picture';

const typeOf = (bytes: Buffer | string): string | undefined => pictureIn(Buffer.from(bytes as string))?.type;

describe('a picture is known by its content, whatever its name says', () => {
  it.each<[string, Buffer | string]>([
    ['image/png', Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0])],
    ['image/jpeg', Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0])],
    ['image/gif', 'GIF89a....'],
    ['image/webp', 'RIFF\u0001\u0002\u0003\u0004WEBPVP8 '],
    ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['image/svg+xml', '\uFEFF<?xml version="1.0"?>\r\n<!-- drawn > by -- hand -->\r\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/svg11.dtd">\n<svg>'],
  ])('%s', (type, bytes) => {
    expect(typeOf(bytes)).toBe(type);
  });

  it.each([
    ['a text about pictures', 'PNG or GIF89a?'], ['a page with a drawing in it', '<html><svg></svg></html>'], ['nothing', ''], ['another XML', '<?xml version="1.0"?><note/>'],
  ])('%s is none', (_what, text) => {
    expect(typeOf(text)).toBeUndefined();
  });

  it('its bytes come whole', () => {
    expect(pictureIn(Buffer.from('GIF87a\u0000\u0001'))?.data).toBe(Buffer.from('GIF87a\u0000\u0001').toString('base64'));
  });
});
