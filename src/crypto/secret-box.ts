import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Thrown when a sealed value cannot be opened: wrong key, changed bytes or not a sealed value. */
export class SecretBoxError extends Error {
  constructor() {
    super('Could not open the sealed value');
    this.name = 'SecretBoxError';
  }
}

/**
 * Encrypts secrets the API must use again later (such as the Hevy key) with AES-256-GCM.
 * A sealed value is `iv (12 bytes) | auth tag (16 bytes) | ciphertext`.
 */
export class SecretBox {
  constructor(private readonly key: Buffer) {
    if (key.length !== KEY_BYTES) {
      throw new Error(`The encryption key must be ${KEY_BYTES} bytes`);
    }
  }

  seal(plain: string): Buffer {
    // A fresh IV every time: with GCM, reusing an IV under the same key breaks its security.
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  }

  open(sealed: Buffer): string {
    if (sealed.length < IV_BYTES + TAG_BYTES) {
      throw new SecretBoxError();
    }
    const iv = sealed.subarray(0, IV_BYTES);
    const tag = sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = sealed.subarray(IV_BYTES + TAG_BYTES);
    try {
      const decipher = createDecipheriv(ALGORITHM, this.key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
      // final() throws when the tag does not match: the bytes or the key are not the original ones.
      throw new SecretBoxError();
    }
  }
}
