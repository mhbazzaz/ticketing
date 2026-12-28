-- Stable queue ordering, including simultaneous updates.
create index ticket_updated on tickets(updated desc,id desc);
create index ticket_owner_updated on tickets(owner,updated desc,id desc);
create index ticket_agent_updated on tickets(agent,updated desc,id desc);
drop index if exists queue;
drop index if exists customer_queue;
create index ticket_created on tickets(created);
create index ticket_active on tickets(owner) where status not in ('closed','resolved');
create index flow_match on flows(category,id desc) where enabled;
create index sessions_user on sessions(uid);
create index sessions_expiration on sessions(expires);
create index answers_ticket on answers(ticket);
create index answers_latest on answers(survey,created desc);
create index users_name on users(name,id);
create index sla_ready on tickets(
 least(case when answered is null then due end,next_due,resolve_due),id
) where supervisor is not null and escalated is null and status not in ('resolved','closed');
drop index if exists escalation_queue;
alter table outbox add column lease uuid;
alter table tickets add column version int not null default 1;
create function ticket_revision() returns trigger language plpgsql as $$
begin
 new.version:=old.version+1;
 return new;
end $$;
create trigger ticket_revision before update on tickets for each row execute function ticket_revision();
create or replace function notify_change() returns trigger language plpgsql as $$
begin
 perform pg_notify('desk_change',json_build_object('owner',new.owner,'ticket',new.id)::text);
 return new;
end $$;
