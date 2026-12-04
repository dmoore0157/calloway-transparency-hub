-- Residents choose whether the hub team may send their report to the Road Department for them, contact details included.
-- Default true: the report form asks for these details because the county's form requires them, and the hub team
-- submitting that form for the resident is the service. The Admin "Send to county" helper omits the contact fields when false.
alter table hub.ticket_contacts add column if not exists share_with_county boolean not null default true;
