import crypto from 'node:crypto';
import type { PaymentInstruction } from './types.ts';

const RSA_MODULUS_BITS = 2048;
const RSA_ENCRYPTED_KEY_BYTES = 256;
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

export class HybridCryptoService {
  private readonly publicKey: crypto.KeyObject;
  private readonly privateKey: crypto.KeyObject;
  private readonly publicKeyDerBase64: string;
  private readonly sessionSecret: Buffer;

  constructor() {
    const privatePem = process.env.RSA_PRIVATE_KEY_PEM?.trim();
    if (privatePem) {
      this.privateKey = crypto.createPrivateKey(privatePem);
      this.publicKey = crypto.createPublicKey(this.privateKey);
    } else {
      const pair = crypto.generateKeyPairSync('rsa', {
        modulusLength: RSA_MODULUS_BITS,
        publicKeyEncoding: { type: 'spki', format: 'der' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
      this.privateKey = crypto.createPrivateKey(pair.privateKey);
      this.publicKey = crypto.createPublicKey({ key: pair.publicKey, format: 'der', type: 'spki' });
    }

    const spkiDer = this.publicKey.export({ type: 'spki', format: 'der' });
    this.publicKeyDerBase64 = Buffer.from(spkiDer).toString('base64');

    const envSessionSecret = process.env.SESSION_SECRET?.trim();
    this.sessionSecret = envSessionSecret
      ? crypto.createHash('sha256').update(envSessionSecret).digest()
      : crypto.randomBytes(32);
  }

  getPublicKeyBase64(): string {
    return this.publicKeyDerBase64;
  }

  getPublicKeyFingerprint(): string {
    return crypto
      .createHash('sha256')
      .update(Buffer.from(this.publicKeyDerBase64, 'base64'))
      .digest('hex')
      .slice(0, 24);
  }

  encrypt(instruction: PaymentInstruction, customPublicKeyDerBase64?: string): string {
    const plaintext = Buffer.from(JSON.stringify(instruction), 'utf8');
    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(GCM_IV_BYTES);

    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const aesCiphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const gcmPayload = Buffer.concat([aesCiphertext, authTag]);

    const targetPubKey = customPublicKeyDerBase64
      ? crypto.createPublicKey({
          key: Buffer.from(customPublicKeyDerBase64, 'base64'),
          format: 'der',
          type: 'spki',
        })
      : this.publicKey;

    const encryptedAesKey = crypto.publicEncrypt(
      {
        key: targetPubKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      aesKey
    );

    return Buffer.concat([encryptedAesKey, iv, gcmPayload]).toString('base64');
  }

  decrypt(base64Ciphertext: string): PaymentInstruction {
    const all = Buffer.from(base64Ciphertext, 'base64');
    if (all.length < RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES + GCM_TAG_BYTES + 2) {
      throw new Error('Ciphertext too short');
    }

    const encryptedAesKey = all.subarray(0, RSA_ENCRYPTED_KEY_BYTES);
    const iv = all.subarray(RSA_ENCRYPTED_KEY_BYTES, RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES);
    const gcmPayload = all.subarray(RSA_ENCRYPTED_KEY_BYTES + GCM_IV_BYTES);

    if (gcmPayload.length < GCM_TAG_BYTES + 1) {
      throw new Error('Malformed GCM payload');
    }

    const ciphertext = gcmPayload.subarray(0, gcmPayload.length - GCM_TAG_BYTES);
    const authTag = gcmPayload.subarray(gcmPayload.length - GCM_TAG_BYTES);

    const aesKey = crypto.privateDecrypt(
      {
        key: this.privateKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      encryptedAesKey
    );

    if (aesKey.length !== 32) {
      throw new Error('Unexpected AES key length');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(plaintext.toString('utf8')) as PaymentInstruction;

    if (
      !parsed ||
      typeof parsed.senderVpa !== 'string' ||
      typeof parsed.receiverVpa !== 'string' ||
      typeof parsed.amount !== 'number' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.signedAt !== 'number'
    ) {
      throw new Error('Invalid decrypted PaymentInstruction shape');
    }

    return parsed;
  }

  hashCiphertext(base64Ciphertext: string): string {
    return crypto.createHash('sha256').update(base64Ciphertext, 'utf8').digest('hex');
  }

  sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  issueSessionToken(userId: number): { token: string; tokenHash: string; expiresAt: number } {
    const raw = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
    const payload = `${userId}.${expiresAt}.${raw}`;
    const sig = crypto.createHmac('sha256', this.sessionSecret).update(payload).digest('hex');
    const token = `${payload}.${sig}`;
    const tokenHash = this.sha256Hex(token);
    return { token, tokenHash, expiresAt };
  }

  verifySessionSignature(token: string): { userId: number; expiresAt: number; tokenHash: string } | null {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [uidStr, expStr, raw, sig] = parts;
    const payload = `${uidStr}.${expStr}.${raw}`;
    const expectedSig = crypto.createHmac('sha256', this.sessionSecret).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const userId = Number(uidStr);
    const expiresAt = Number(expStr);
    if (!Number.isInteger(userId) || !Number.isFinite(expiresAt) || expiresAt < Date.now()) {
      return null;
    }
    return { userId, expiresAt, tokenHash: this.sha256Hex(token) };
  }
}
