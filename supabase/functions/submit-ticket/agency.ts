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
  const plain = (s: string, max: number) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').slice(0, max);
  form.getTextField('C_Name').setText(plain(fields.name, 70));
  form.getTextField('C_Address').setText(plain(fields.address, 100));
  form.getTextField('C_Number').setText(plain(fields.phone, 35));
  form.getTextField('C_Location').setText(plain(fields.location, 150));
  form.getTextField('RI_Other').setText(plain(fields.description, 100));
  // Mark only categories that match the City's printed choices. Other concerns
  // use the form's Other checkbox and explanation; the email carries full detail.
  const issueBox = fields.category === 'pothole' ? 'RI_1' : fields.category === 'vegetation' || fields.category === 'downed_tree' ? 'RI_5' : 'RI_10';
  form.getRadioGroup(issueBox).select('Yes');
  const filled = await doc.save();
  let binary = ''; for (let i = 0; i < filled.length; i += 8192) binary += String.fromCharCode(...filled.slice(i, i + 8192));
  return btoa(binary);
}
