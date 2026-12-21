-- Public archive of sent Brief issues, so readers can see an issue before they subscribe.
-- Returns only issues that were sent, and strips the editor-only header the same way sending does.
create or replace function public.brief_past_issues(p_limit int default 12)
returns table (id uuid, subject text, frequency text, sent_at timestamptz, body text, images jsonb)
language sql
stable
security definer
set search_path = hub, public
as $$
  select i.id, i.subject, i.frequency, i.sent_at,
         regexp_replace(i.body, '^THE CALLOWAY BRIEF — EDITORIAL DRAFT\n\nReview[^\n]*\n\n', '') as body,
         coalesce(i.images, '{}'::jsonb) - 'required' - 'context' as images
  from hub.brief_issues i
  where i.status = 'sent' and i.sent_at is not null
  order by i.sent_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 52);
$$;

revoke all on function public.brief_past_issues(int) from public;
grant execute on function public.brief_past_issues(int) to anon, authenticated;
