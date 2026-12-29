import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { SITE_URL } from './common.ts';

export const CITY_FORM_URL = 'https://www.murrayky.gov/assets/files/uploads/_20241028150015810_3085b8504cae4c31b3dd6ed200f9401a.pdf';
// The site's own copy of that form (public/forms), so a change on the City's page cannot break a send.
const CITY_FORM_COPY = `${SITE_URL}/forms/murray-street-complaint.pdf`;
export const CITY_STREET_EMAIL = 'Fortis_StreetComplaint@murrayky.gov';
export type Agency = 'county' | 'city_murray';

export function dispatchAgency(maintainer: string, consent: boolean): Agency | null {
  if (!consent) return null;
  return maintainer === 'county' || maintainer === 'city_murray' ? maintainer : null;
}

export function replyAddress(id: string, domain: string): string | null {
  if (!/^[a-z0-9.-]+$/i.test(domain) || !/^CT-\d{4}-\d{4,}$/.test(id)) return null;
  return `roads+${id.toLowerCase()}@${domain.toLowerCase()}`;
}

export function ticketFromAddress(recipient: string, domain: string): string | null {
  const safe = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = recipient.toLowerCase().match(new RegExp(`^roads\\+(ct-\\d{4}-\\d{4,})@${safe}$`, 'i'));
  return match ? match[1].toUpperCase() : null;
}

// Fill the original City PDF. The email text carries the complete report, including details
// that do not fit the City's short form fields. Failure keeps the ticket queued, never "sent".
export async function cityPdf(fields: { name: string; address: string; phone: string; location: string; description: string; category: string }): Promise<string> {
  const blank = await fetch(CITY_FORM_COPY, { signal: AbortSignal.timeout(15000) });
  if (!blank.ok) throw new Error(`city_form_${blank.status}`);
  const doc = await PDFDocument.load(await blank.arrayBuffer());
  const form = doc.getForm();
  // The form's boxes are short. Small type fits about this much; a longer answer says where the rest is.
  const plain = (s: string, max: number) => { const t = s.normalize('NFKD').replace(/\s+/g, ' ').replace(/[^\x20-\x7e]/g, '').trim(); return t.length <= max ? t : `${t.slice(0, max - 13).trimEnd()}... see email`; };
  const fill = (name: string, value: string, max: number, size: number) => { const f = form.getTextField(name); f.setText(plain(value, max)); f.setFontSize(size); };
  fill('C_Name', fields.name, 45, 9);
  fill('C_Address', fields.address, 55, 7);
  fill('C_Number', fields.phone, 35, 9);
  fill('C_Location', fields.location, 72, 7);
  fill('RI_Other', fields.description, 82, 7);
  // Mark only categories that match the City's printed choices. Other concerns
  // use the form's Other checkbox and explanation; the email carries full detail.
  const issueBox = fields.category === 'pothole' ? 'RI_1' : fields.category === 'vegetation' || fields.category === 'downed_tree' ? 'RI_5' : 'RI_10';
  form.getRadioGroup(issueBox).select('Yes');
  const filled = await doc.save();
  let binary = ''; for (let i = 0; i < filled.length; i += 8192) binary += String.fromCharCode(...filled.slice(i, i + 8192));
  return btoa(binary);
}
