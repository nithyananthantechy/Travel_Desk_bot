import CryptoJS from 'crypto-js';

const getKey = (): string => {
  const key = process.env.ENCRYPTION_KEY || 'default-32-char-key-change-in-prod!!';
  if (key.length < 32) {
    return key.padEnd(32, '0').slice(0, 32);
  }
  return key.slice(0, 32);
};

export function encrypt(plainText: string): string {
  return CryptoJS.AES.encrypt(plainText, getKey()).toString();
}

export function decrypt(cipherText: string): string {
  const bytes = CryptoJS.AES.decrypt(cipherText, getKey());
  return bytes.toString(CryptoJS.enc.Utf8) || '';
}
