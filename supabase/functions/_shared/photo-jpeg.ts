// The browser re-encodes every upload as baseline JPEG. Reject other encodings and
// strip application/comment segments and trailing bytes instead of trusting client metadata.
export function sanitizeRoadJpeg(b: Uint8Array): { bytes: Uint8Array; w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts = [b.subarray(0, 2)];
  let i = 2, w = 0, h = 0;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i+1], len = (b[i+2] << 8) | b[i+3], end = i + 2 + len;
    if (len < 2 || end > b.length || marker === 0xd8 || marker === 0xd9 || marker === 0 || marker === 0xff) return null;
    if (marker === 0xc0) {
      if (len < 8 || w || h) return null;
      h = (b[i+5] << 8) | b[i+6]; w = (b[i+7] << 8) | b[i+8];
      if (!w || !h || w > 4096 || h > 4096) return null;
    } else if (marker >= 0xc1 && marker <= 0xcf && marker !== 0xc4) return null;
    if (marker === 0xda) {
      if (!w || !h) return null;
      // Accept a single baseline scan, escaped FF data and restart markers only.
      for (let j = end; j < b.length - 1; j++) {
        if (b[j] !== 0xff) continue;
        const next = b[++j];
        if (next === 0 || (next >= 0xd0 && next <= 0xd7)) continue;
        if (next !== 0xd9) return null;
        parts.push(b.subarray(i, j+1));
        const bytes = new Uint8Array(parts.reduce((n,p) => n+p.length, 0));
        let offset = 0; for (const p of parts) { bytes.set(p, offset); offset += p.length; }
        return { bytes, w, h };
      }
      return null;
    }
    if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) parts.push(b.subarray(i, end));
    i = end;
  }
  return null;
}
