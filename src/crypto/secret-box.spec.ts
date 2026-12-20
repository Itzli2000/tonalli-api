import { randomBytes } from 'node:crypto';
import { SecretBox, SecretBoxError } from './secret-box';

describe('SecretBox', () => {
  const box = new SecretBox(randomBytes(32));

  it('opens what it sealed', () => {
    expect(box.open(box.seal('a made-up secret'))).toBe('a made-up secret');
  });

  it('seals the same text differently each time', () => {
    expect(box.seal('same text').equals(box.seal('same text'))).toBe(false);
  });

  it('does not contain the text in the sealed bytes', () => {
    expect(box.seal('visible-secret').toString('latin1')).not.toContain('visible-secret');
  });

  it('throws SecretBoxError when one byte is changed', () => {
    const sealed = box.seal('a made-up secret');
    sealed[sealed.length - 1] ^= 0x01;
    expect(() => box.open(sealed)).toThrow(SecretBoxError);
  });

  it('throws SecretBoxError with a different key', () => {
    const other = new SecretBox(randomBytes(32));
    expect(() => other.open(box.seal('a made-up secret'))).toThrow(SecretBoxError);
  });

  it('throws SecretBoxError when the value is too short to be sealed', () => {
    expect(() => box.open(Buffer.alloc(10))).toThrow(SecretBoxError);
  });

  it('refuses a key that is not 32 bytes', () => {
    expect(() => new SecretBox(randomBytes(16))).toThrow(/32 bytes/);
  });
});
