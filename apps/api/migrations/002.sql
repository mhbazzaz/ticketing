alter table users add permissions text[] not null default '{tickets,assign,publish,reports}', add mfa text, add pending text, add last_step bigint, add recovery text unique, add recovery_until timestamptz;
create table outbox(id bigserial primary key,kind text not null,payload jsonb not null,attempts int not null default 0,available timestamptz default now(),sent timestamptz,failed boolean not null default false);
create index pending_outbox on outbox(available) where sent is null and not failed;
create table intake(channel text,external_id text, ticket int references tickets,primary key(channel,external_id));
create table destinations(ticket int primary key references tickets, address text not null);
create table surveys(id serial primary key,title text not null,questions jsonb not null,active boolean default true);
create table answers(survey int references surveys,ticket int references tickets,answers jsonb not null,created timestamptz default now(),primary key(survey,ticket));
create table flows(id serial primary key,category text references services,priority text,channel text,agent int references users,approval boolean default false,escalate int references users,enabled boolean default true);
alter table tickets add approval text default 'none', add escalated timestamptz, add supervisor int references users,add calendar boolean default false;
alter table rules add calendar boolean default false;
create table holidays(day date primary key);
create index escalation_queue on tickets(least(due,next_due,resolve_due)) where supervisor is not null and escalated is null;
create function deadline(origin timestamptz,h int,business boolean) returns timestamptz language plpgsql as $$
declare local_time timestamp := origin at time zone 'Asia/Tehran';
remaining interval := make_interval(hours=>h);
closing timestamp;
begin
 if not business then return origin+remaining; end if;
 while remaining>interval '0' loop
   local_time:=greatest(local_time,local_time::date+time '09:00');
   closing:=local_time::date+time '17:00';
   if extract(dow from local_time) not in (4,5) and not exists(select from holidays where day=local_time::date) and local_time<closing then
     if closing-local_time>=remaining then return (local_time+remaining) at time zone 'Asia/Tehran';end if;
     remaining:=remaining-(closing-local_time);
   end if;
   local_time:=local_time::date+1;
 end loop;
 return local_time at time zone 'Asia/Tehran';
end $$;
create function route_new() returns trigger language plpgsql as $$
declare f flows; r rules;
begin
 select * into r from rules where category=new.category;
 new.calendar:=coalesce(r.calendar,false);
 if new.calendar then
 new.due:=deadline(new.created,r.hours,true);
 new.resolve_due:=deadline(new.created,r.resolution,true);
 end if;
 select * into f from flows where enabled and category=new.category and (priority is null or priority=new.priority) and (channel is null or channel=new.channel) order by id desc limit 1;
 if found then
 new.agent:=coalesce(f.agent,new.agent);
 new.approval:=case when f.approval then 'pending' else 'none' end;
 new.supervisor:=f.escalate;
 end if;
 return new;
end $$;
create trigger routing before insert on tickets for each row execute function route_new();
create function notify_change() returns trigger language plpgsql as $$
begin
 perform pg_notify('desk_change',new.owner::text);
 return new;
end $$;
create trigger ticket_change after insert or update on tickets for each row execute function notify_change();
