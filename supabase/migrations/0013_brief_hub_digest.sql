-- Regenerate untouched editorial drafts as new ticket updates and minutes arrive.
alter table hub.brief_issues add column auto_body_hash text;
alter table hub.brief_issues add column images jsonb not null default '{}'::jsonb;
update storage.buckets set allowed_mime_types = array['image/webp','image/jpeg'] where id = 'brief-images';
