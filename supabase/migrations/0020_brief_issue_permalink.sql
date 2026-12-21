-- Public permalink and build-time preview index for sent newsletter issues only.
create or replace function public.brief_issue_by_id(p_id uuid)
returns table (id uuid, subject text, frequency text, sent_at timestamptz, body text, images jsonb)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.subject, i.frequency, i.sent_at,
         regexp_replace(i.body, '^THE CALLOWAY BRIEF — EDITORIAL DRAFT\n\nReview[^\n]*\n\n', '') as body,
         coalesce(i.images, '{}'::jsonb) - 'required' - 'context' as images
  from hub.brief_issues i
  where i.id = p_id and i.status = 'sent' and i.sent_at is not null;
$$;

create or replace function public.brief_issue_share_index()
returns table (id uuid, subject text, sent_at timestamptz, image_url text)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.subject, i.sent_at, i.images->>'hero' as image_url
  from hub.brief_issues i
  where i.status = 'sent' and i.sent_at is not null
  order by i.sent_at desc;
$$;

revoke all on function public.brief_issue_by_id(uuid) from public;
revoke all on function public.brief_issue_share_index() from public;
grant execute on function public.brief_issue_by_id(uuid) to anon, authenticated;
grant execute on function public.brief_issue_share_index() to anon, authenticated;
