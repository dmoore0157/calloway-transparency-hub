-- The newsletter bucket retains its existing size limit and only accepts raster image formats.
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'image/png')
where id = 'brief-images' and allowed_mime_types is not null
  and not ('image/png' = any(allowed_mime_types));
