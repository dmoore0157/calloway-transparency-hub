// Catches the common slips in the part after the @ ("gmial.com", "yahoo.con"). It only suggests: the reader decides.
// A slip in the name before the @ cannot be detected, which is why signup is double opt-in.
const DOMAIN_FIXES: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmil.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yhoo.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yaoo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com',
  'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com',
  'aol.co': 'aol.com', 'att.ne': 'att.net', 'at.net': 'att.net', 'bellsouth.ne': 'bellsouth.net', 'comcast.ne': 'comcast.net',
  'murraystate.ed': 'murraystate.edu', 'muraystate.edu': 'murraystate.edu',
};
const TLD_FIXES: Record<string, string> = { con: 'com', cmo: 'com', ocm: 'com', vom: 'com', 'com,': 'com', nte: 'net', ent: 'net', ogr: 'org', edi: 'edu' };

/** A corrected address when the domain looks like a known typo, otherwise null. */
export function suggestEmail(input: string): string | null {
  const email = input.trim(), at = email.lastIndexOf('@');
  if (at < 1 || at === email.length - 1) return null;
  const name = email.slice(0, at), domain = email.slice(at + 1).toLowerCase();
  let fixed = DOMAIN_FIXES[domain];
  if (!fixed) {
    const dot = domain.lastIndexOf('.'), tld = dot > 0 ? TLD_FIXES[domain.slice(dot + 1)] : undefined;
    if (tld) fixed = `${domain.slice(0, dot)}.${tld}`;
    if (fixed && DOMAIN_FIXES[fixed]) fixed = DOMAIN_FIXES[fixed];
  }
  return fixed && fixed !== domain ? `${name}@${fixed}` : null;
}
