import { callFn } from './supabase';
import { deviceToken } from './device';

/** Photos a resident attaches to a road ticket: shrunk and re-encoded on the device (which drops EXIF, including GPS), then uploaded for review. */
export const MAX_PHOTOS = 4;

export async function resizePhoto(file: File, max = 1600): Promise<File> {
  let source: ImageBitmap | HTMLImageElement;
  let url: string | undefined;
  try {
    // Some browsers cannot create an ImageBitmap from a phone photo, but can display it.
    try { source = await createImageBitmap(file); }
    catch {
      url = URL.createObjectURL(file);
      const image = new Image(); image.src = url;
      await image.decode();
      source = image;
    }
    const width = source instanceof ImageBitmap ? source.width : source.naturalWidth;
    const height = source instanceof ImageBitmap ? source.height : source.naturalHeight;
    if (!width || !height) throw new Error('Empty image');
    const scale = Math.min(1, max / Math.max(width, height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(width * scale)); c.height = Math.max(1, Math.round(height * scale));
    const ctx = c.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(source, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob || blob.type !== 'image/jpeg') throw new Error('JPEG conversion failed');
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' }); // canvas output omits source EXIF/GPS
  } catch {
    throw new Error('This photo could not be prepared. Try taking a new photo or choosing a JPEG or PNG image.');
  } finally {
    if (typeof ImageBitmap !== 'undefined' && source! instanceof ImageBitmap) source.close();
    if (url) URL.revokeObjectURL(url);
  }
}

/** Uploads one already-resized photo. With a ticket id it is attached to that ticket at once (pending review); without, the report form attaches it on submit. */
export async function uploadPhoto(file: File, ticketId?: string): Promise<string> {
  const fd = new FormData(); fd.append('file', file, 'photo.jpg'); fd.append('device_token', deviceToken()); if (ticketId) fd.append('ticket_id', ticketId);
  const r = await callFn<{ photo_id: string }>('upload-photo', fd);
  return r.photo_id;
}
