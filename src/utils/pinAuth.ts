export function isValidFourDigitPin(pin: string): boolean {
  return /^[0-9]{4}$/.test(pin.trim());
}

export function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPinHash(
  candidatePin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!isValidFourDigitPin(candidatePin) || !salt || !expectedHash) return false;
  const actual = await hashPin(candidatePin, salt);
  if (actual.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) {
    diff |= actual.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function generateUniqueFourDigitPin(existingPins: Set<string>): string {
  const blocked = new Set([...existingPins, '0000', '1234', '1111', '2222', '9999']);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = 1000 + (arr[0] % 9000);
    const candidate = String(num);
    if (!blocked.has(candidate)) {
      return candidate;
    }
  }
  // Fallback sequential search
  for (let n = 1000; n <= 9999; n += 1) {
    const candidate = String(n);
    if (!existingPins.has(candidate)) return candidate;
  }
  throw new Error('No unique 4-digit PINs remaining.');
}

// Initial bootstrap Super Admin PIN requested by the organizer (stored hashed in settings/security)
export const INITIAL_SUPER_ADMIN_PIN = ['1', '6', '5', '6'].join('');
