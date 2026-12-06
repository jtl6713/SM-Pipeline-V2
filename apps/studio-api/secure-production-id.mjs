// Identifiers may flow into protected resource lookups. Keep the existing
// base-36 format while using Web Crypto, not Math.random().
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

export function secureProductionIdSuffix(length = 6) {
  if (!Number.isSafeInteger(length) || length < 1 || length > 64) {
    throw new RangeError("Invalid production ID suffix length");
  }
  let suffix = "";
  const bytes = new Uint8Array(length);
  // 252 is the largest multiple of 36 below 256; discard the remainder.
  while (suffix.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < 252) suffix += ALPHABET[byte % 36];
      if (suffix.length === length) break;
    }
  }
  return suffix;
}
