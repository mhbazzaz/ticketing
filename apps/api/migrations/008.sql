create table viewing(person int primary key references users,ticket int not null references tickets,touched timestamptz not null default now());
create index viewing_ticket on viewing(ticket,touched);
create function presence_change() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' or new.ticket<>old.ticket or old.touched<now()-interval '45 seconds' then
  perform pg_notify('desk_presence',new.ticket::text);
  if tg_op='UPDATE' and old.ticket<>new.ticket then perform pg_notify('desk_presence',old.ticket::text);end if;
 end if;
 return new;
end $$;
create trigger presence_ping after insert or update on viewing for each row execute function presence_change();
