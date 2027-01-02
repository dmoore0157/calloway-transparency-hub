-- Legacy production baseline, verified read-only 2027-01-02 from pg_get_functiondef and ACL.
-- 0007 revokes the RPC, but the original creation was not recorded in the repository.
-- This is an explicit bootstrap fixture ONLY; it does not modify or deploy production.
create or replace function hub.set_ticket_status(p_ticket text, p_status hub.ticket_status, p_actor hub.actor_type, p_note text default null)
returns void language plpgsql security definer set search_path to 'hub', 'public' as $function$
begin
  perform set_config('hub.actor', p_actor::text, true);
  perform set_config('hub.note', coalesce(p_note, ''), true);
  update hub.tickets set status = p_status where id = p_ticket;
end $function$;
revoke execute on function hub.set_ticket_status(text,hub.ticket_status,hub.actor_type,text) from public, anon, authenticated;
grant execute on function hub.set_ticket_status(text,hub.ticket_status,hub.actor_type,text) to service_role;
