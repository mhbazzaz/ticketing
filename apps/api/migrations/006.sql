create table macros(id serial primary key,title text not null,body text not null,category text references services on update cascade on delete set null,tags text[] not null default '{}',active boolean not null default true);
create table saved_views(id serial primary key,owner int not null references users,name text not null,team int references teams,filters jsonb not null,columns text[] not null,pinned boolean not null default false);
create index views_owner on saved_views(owner);
create index views_team on saved_views(team);
create table watchers(ticket int references tickets,person int references users,primary key(ticket,person));
create table activities(id serial primary key,ticket int not null references tickets,title text not null,kind text not null,person int not null references users,due timestamptz not null,reminder timestamptz,done boolean not null default false);
create index tasks_person on activities(person,due) where not done;
create index task_reminders on activities(reminder) where reminder is not null and not done;
create index tasks_ticket on activities(ticket);
create table notices(id serial primary key,person int not null references users,ticket int not null references tickets,body text not null,created timestamptz default now(),seen boolean default false);
create index notices_feed on notices(person,id desc);
create table preferences(person int primary key references users,mail boolean not null default false,inbox boolean not null default true);
create table closing_policy(singleton boolean primary key default true check(singleton),resolved int,waiting int,actor int references users);
insert into closing_policy default values;
create index close_ready on tickets(status,updated) where status in ('resolved','waiting');

create function desk_notice(recipient int,tid int,summary text) returns void language plpgsql as $$
declare target users; pref preferences;
begin
 select * into target from users where id=recipient;
 if not found or (target.role='agent' and not ('tickets'=any(target.permissions))) then return;end if;
 if target.role='customer' and not exists(select from tickets where id=tid and owner=recipient) then return;end if;
 select * into pref from preferences where person=recipient;
 if coalesce(pref.inbox,true) then
  insert into notices(person,ticket,body) values(recipient,tid,summary);
 end if;
 if pref.mail then
  insert into outbox(kind,payload) values('email',jsonb_build_object('ticket',tid,'to',target.email,'subject','رسا [#'||tid||']','text',summary));
 end if;
end $$;

create function ticket_notices() returns trigger language plpgsql as $$
declare actor_id int;
begin
 if tg_op='INSERT' then
   perform desk_notice(new.owner,new.id,'درخواست ثبت شد');
 elsif old.status is distinct from new.status then
   perform desk_notice(new.owner,new.id,case new.status when 'resolved' then 'درخواست حل شد' when 'closed' then 'درخواست بسته شد' else 'وضعیت درخواست تغییر کرد' end);
 end if;
 if new.agent is not null and (tg_op='INSERT' or new.agent is distinct from old.agent) then
   perform desk_notice(new.agent,new.id,'تیکت به شما ارجاع شد');
   perform desk_notice(person,new.id,'کارشناس تیکت تغییر کرد') from watchers where ticket=new.id and person<>new.agent;
 end if;
 if new.approval='pending' and (tg_op='INSERT' or old.approval is distinct from new.approval) then
   perform desk_notice(id,new.id,'درخواست در انتظار تأیید') from users where role='admin' or (role='agent' and 'approve'=any(permissions));
 end if;
 if new.escalated is not null and old.escalated is null then
   for actor_id in select new.agent union select person from watchers where ticket=new.id loop
    perform desk_notice(actor_id,new.id,'مهلت رسیدگی گذشت');
   end loop;
 end if;
 return new;
end $$;
create trigger desk_events after insert or update on tickets for each row execute function ticket_notices();
