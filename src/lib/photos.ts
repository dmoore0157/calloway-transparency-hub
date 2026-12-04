import { callFn } from './supabase';
import { deviceToken } from './device';

/** Photos a resident attaches to a road ticket: shrunk and re-encoded on the device (which drops EXIF, including GPS), then uploaded for review. */
export const MAX_PHOTOS = 4;

export async function resizePhoto(file: File, max = 1600): Promise<File> {
  const bmp = await createImageBitmap(file).catch(() => null); if (!bmp) return file;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.85));
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' }); // canvas re-encode drops EXIF (and GPS) on the device
}

/** Uploads one already-resized photo. With a ticket id it is attached to that ticket at once (pending review); without, the report form attaches it on submit. */
export async function uploadPhoto(file: File, ticketId?: string): Promise<string> {
  const fd = new FormData(); fd.append('file', file, 'photo.jpg'); fd.append('device_token', deviceToken()); if (ticketId) fd.append('ticket_id', ticketId);
  const r = await callFn<{ photo_id: string }>('upload-photo', fd);
  return r.photo_id;
}
