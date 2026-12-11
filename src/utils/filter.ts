/**
 * Simple filter for child-safe nicknames in Indonesian
 */

const BLOCKED_WORDS = [
  'anjing', 'babi', 'bangsat', 'kontol', 'memek', 'jembut', 'itil',
  'pantek', 'asu', 'bajingan', 'tolol', 'goblok', 'idiot', 'bodoh',
  'bejad', 'kampret', 'tai', 'perek', 'lonte', 'ngentot', 'bitch', 'fuck'
];

export function sanitizeNickname(input: string): string {
  // Hanya izinkan huruf, angka, dan spasi
  let cleaned = input.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  if (cleaned.length > 12) {
    cleaned = cleaned.substring(0, 12);
  }

  // Cek kata kasar
  const lower = cleaned.toLowerCase();
  for (const word of BLOCKED_WORDS) {
    if (lower.includes(word)) {
      return 'Jagoan Pintar';
    }
  }

  return cleaned || 'Jagoan Pintar';
}
