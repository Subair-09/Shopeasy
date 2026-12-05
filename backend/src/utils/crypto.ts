import crypto from 'crypto';
import { ENV } from '../config/env';

const ENC_PREFIX = 'enc:v1:';

const getEncryptionKey = (): Buffer => {
  const seed = ENV.PAYMENT_ENCRYPTION_KEY || ENV.JWT_ACCESS_SECRET;
  return crypto.createHash('sha256').update(seed).digest();
};

/**
 * Encrypts a sensitive string using AES-256-GCM before storing in MongoDB.
 */
export const encryptSecret = (plaintext: string): string => {
  if (!plaintext) return '';
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypts an AES-256-GCM encrypted secret.
 * Transparently passes through legacy unencrypted strings (sk_test_... / sk_live_...).
 */
export const decryptSecret = (stored: string): string => {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  try {
    const body = stored.slice(ENC_PREFIX.length);
    const [ivHex, authTagHex, cipherHex] = body.split(':');
    if (!ivHex || !authTagHex || !cipherHex) return '';

    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
};
