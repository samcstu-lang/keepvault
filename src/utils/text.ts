/**
 * Removes unpaired UTF-16 surrogates (caused by slicing mid-emoji) and invalid
 * ASCII control characters so JSON.stringify always produces valid UTF-8 JSON.
 */
export function sanitizeForJson(input: string | null | undefined): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    // Valid surrogate pair
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i += 1;
      }
      // else: drop orphaned high surrogate
      continue;
    }
    // Drop orphaned low surrogate
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    // Drop non-printable C0 control chars except tab, LF, CR
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      continue;
    }
    out += input[i];
  }
  return out;
}

/** Slices text safely without splitting an emoji / surrogate pair in half. */
export function safeSlice(
  input: string | null | undefined,
  maxChars: number
): string {
  const clean = sanitizeForJson(input);
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  return sanitizeForJson(sliced);
}
