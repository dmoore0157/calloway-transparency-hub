import { sanitizeRoadJpeg } from '../_shared/photo-jpeg.ts';
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { service, hub, json, fail, preflight, sha256, ipOf, underLimit } from './common.ts';

const MAX = 5 * 1024 * 1024;
Deno.serve(async (req) => {
  const pf = preflight(req); if (pf) return pf;
  if (req.method !== 'POST') return fail('method', 'POST only', 405);
  const sb = service(); const ipHash = await sha256(ipOf(req));
  if (!(await underLimit(sb, `photo:ip:${ipHash}`, 30))) return fail('rate_limited', 'Too many uploads today', 429);
  let form: FormData; try { form = await req.formData(); } catch { return fail('bad_form', 'Send multipart/form-data with a "file" field'); }
  const file = form.get('file'); const ticketId = String(form.get('ticket_id') ?? '') || null;
  if (!(file instanceof File)) return fail('validation', 'Missing file');
  if (file.size > MAX) return fail('too_large', 'Photos must be under 5 MB');
  const original = new Uint8Array(await file.arrayBuffer());
  const clean = sanitizeRoadJpeg(original);
  if (!clean) return fail('type', 'This photo could not be processed. Choose another photo through the report form.');
  const { bytes, w, h } = clean; const type = 'image/jpeg';
  const id = crypto.randomUUID(); const path = `${new Date().getUTCFullYear()}/${id}.jpg`;
  const { error: upErr } = await sb.storage.from('ticket-photos-private').upload(path, bytes, { contentType: type, upsert: false });
  if (upErr) return fail('storage', upErr.message, 500);
  const { error } = await hub(sb).from('ticket_photos').insert({ id, ticket_id: ticketId, status: 'pending', private_path: path, width: w, height: h, bytes: bytes.length });
  if (error) return fail('db', error.message, 500);
  if (ticketId) await hub(sb).from('ticket_events').insert({ ticket_id: ticketId, actor: 'resident', kind: 'note', note: 'Photo added (awaiting review)' });
  return json({ photo_id: id, status: 'pending' });
});
