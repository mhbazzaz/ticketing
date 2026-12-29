create table security_settings(singleton boolean primary key default true check(singleton),minimum int not null default 10,complex boolean not null default false,expiry int not null default 0,sessions int not null default 0,attempts int not null default 8,ips text[] not null default '{}',extensions text[] not null default '{}',mime text[] not null default '{}',retention int not null default 365,directory boolean default false not null);
insert into security_settings default values;
create table units(id serial primary key,name text unique not null,parent int references units,manager int references users);
create table custom_roles(id serial primary key,name text unique not null,permissions text[] not null);
alter table users add failures int default 0 not null,add locked timestamptz,add password_date timestamptz not null default now(),add unit int references units,add profile int references custom_roles,add directory_dn text unique,add active boolean default true not null;
alter table companies add domains text[] not null default '{}',add services text[] not null default '{}';
create table access_rules(person int primary key references users,companies int[] not null,teams int[] not null,personal boolean not null,managed boolean not null);
create table audit_events(id bigserial primary key,actor int references users,event text not null,ip text,created timestamptz not null default now());
create index audit_by_actor on audit_events(actor,created desc);
create index audit_by_date on audit_events(created desc);
create table api_keys(id serial primary key,name text not null,digest text unique not null,scopes text[] not null,last_used timestamptz,revoked boolean default false not null);
create table endpoints(id serial primary key,name text not null,url text not null,alias text not null,events text[] not null,enabled boolean not null);
create table issues(id serial primary key,ticket int not null references tickets,url text,title text not null,actor int references users);
create function visible_company(uid int,cid int) returns boolean language sql stable as $$
 select not exists(select from access_rules where person=uid and cardinality(companies)>0 and not cid=any(companies))
$$;
create function visible_ticket(uid int,tid int) returns boolean language sql stable as $$
 select exists(select from tickets t join users c on c.id=t.owner join users u on u.id=uid
 left join access_rules r on r.person=uid where t.id=tid and u.active and
 (u.role='admin' or (u.role='customer' and t.owner=uid) or
 (u.role='agent' and visible_company(uid,c.company) and
 (r.person is null or (cardinality(r.teams)=0 and not r.personal and not r.managed)
 or t.agent=uid or exists(select from watchers where person=uid and ticket=tid)
 or exists(select from ticket_team where ticket=tid and team=any(r.teams))
 or (r.managed and exists(select from units where manager=uid and id=c.unit))))))
$$;
create function queue_hook(tid int,ev text,only_id int default null) returns void language sql as $$
 insert into outbox(kind,payload) select 'webhook',jsonb_build_object('endpoint',id,'event',ev,'ticket',tid,'time',now())
 from endpoints where enabled and (case when only_id is null then ev=any(events) else id=only_id end)
$$;
create function event_hook() returns trigger language plpgsql as $$
begin
 if tg_table_name='tickets' then perform queue_hook(new.id,case when tg_op='INSERT' then 'created' else 'updated' end);
 elsif tg_table_name='messages' then if not new.internal then perform queue_hook(new.ticket,'reply');end if;
 elsif tg_table_name='answers' then perform queue_hook(new.ticket,'survey');
 else perform queue_hook(new.ticket,'breach'); end if;
 return new;
end $$;
create trigger hook_ticket after insert or update on tickets for each row execute function event_hook();
create trigger hook_message after insert on messages for each row execute function event_hook();
create trigger hook_answer after insert on answers for each row execute function event_hook();
create trigger hook_miss after insert on missed_deadlines for each row execute function event_hook();
create function restrict_service() returns trigger language plpgsql as $$
begin
 if exists(select from users u join companies c on u.company=c.id where u.id=new.owner and cardinality(c.services)>0 and not new.category=any(c.services)) then raise exception 'Service unavailable' using errcode='23514';end if;
 return new;
end $$;
create trigger restrict_service before insert or update of category on tickets for each row execute function restrict_service();
create table tag_skills(person int references users,tag int references tags on delete cascade,primary key(person,tag));
create table availability(person int primary key references users,online boolean not null);
create or replace function run_engine(tid int,trigger_name text) returns void language plpgsql as $$
declare r engine_rules; t tickets; c jsonb; a jsonb; picked int; owner_company int; target_team int;
 step text; idx int; reply text; agent_name text; reason text; new_status text; selected_field fields;
begin
 if not exists(select from engine_rules where enabled and event=trigger_name) then return;end if;
 select * into t from tickets where id=tid for update;
 select company into owner_company from users where id=t.owner;
 for r in select * from engine_rules where enabled and event=trigger_name and (category is null or category=t.category) order by position,id loop
   select * into t from tickets where id=tid;
   c:=r.conditions;a:=r.actions;
   if c->>'priority'<>t.priority or c->>'channel'<>t.channel or c->>'status'<>t.status or (c->>'company')::int<>owner_company then continue;end if;
   if c?'team' and (c->>'team')::int is distinct from coalesce((select team from ticket_team where ticket=tid),(select team from service_routes where category=t.category)) then continue;end if;
   if c?'tag' and not exists(select from ticket_tags where ticket=tid and tag=(c->>'tag')::int) then continue;end if;
   if c?'field' and not exists(select from field_values where ticket=tid and field=(c->>'field')::int and answer=c->>'answer') then continue;end if;
   if c?'business' and (c->>'business')::boolean<>working_now(t.category) then continue;end if;
   if c?'type' and (c->>'type'='provider')<>(exists(select from users where id=t.owner and email like 'provider:%')) then continue;end if;
   if a?'webhook' then perform queue_hook(tid,trigger_name,(a->>'webhook')::int); end if;
   target_team:=(a->>'team')::int;
   if target_team is not null then
     insert into ticket_team values(tid,target_team) on conflict(ticket) do update set team=excluded.team;
   end if;
   if a?'strategy' or a?'agent' or a?'team' then
     select last_agent into picked from engine_rules where id=r.id for update;
     reason:=coalesce(a->>'strategy','fixed');
     select u.id into picked from users u where u.active and visible_company(u.id,owner_company) and not exists(select from availability av where av.person=u.id and not av.online) and (u.role='admin' or (u.role='agent' and 'tickets'=any(u.permissions))) and
       (target_team is null or exists(select from members where team=target_team and person=u.id))
       order by case when reason='fixed' and u.id=(a->>'agent')::int then 0 else 1 end,
       case when reason='skill' and (exists(select from skills where category=t.category and person=u.id) or exists(select from tag_skills sk join ticket_tags tt using(tag) where sk.person=u.id and tt.ticket=tid)) then 0 else 1 end,
       case when reason='round_robin' and u.id<=coalesce(picked,0) then 1 else 0 end,
       case when reason in ('skill','least_open') then (select count(*) from tickets where agent=u.id and status not in ('resolved','closed')) else 0 end,u.id limit 1;
     if picked is null then select min(id) into picked from users where role='admin' and active; end if;
     update engine_rules set last_agent=picked where id=r.id;
     update tickets set agent=picked where id=tid;
     select name into agent_name from users where id=picked;
     insert into messages(ticket,author,internal,body) values(tid,r.actor,true,'ارجاع به '||agent_name||' · '||r.name||' · '||
      case reason when 'skill' then 'مهارت' when 'least_open' then 'کمترین بار کاری' when 'round_robin' then 'نوبتی' else 'ثابت' end);
   end if;
   if a?'priority' then update tickets set priority=a->>'priority' where id=tid;end if;
   if a?'tag' then insert into ticket_tags select tid,id from tags where id=(a->>'tag')::int on conflict do nothing;end if;
   if a?'field' then
     select * into selected_field from fields where id=(a->>'field')::int and category=t.category and not legacy;
     if found and (selected_field.kind<>'select' or a->>'answer'=any(selected_field.options)) and (selected_field.kind<>'number' or a->>'answer' ~ '^-?[0-9]+([.][0-9]+)?$') then
       insert into field_values values(tid,selected_field.id,a->>'answer') on conflict(ticket,field) do update set answer=excluded.answer;
     end if;
   end if;
   if a?'watcher' then insert into watchers select tid,id from users where id=(a->>'watcher')::int and role<>'customer' on conflict do nothing;end if;
   if a?'notify' then perform desk_notice((a->>'notify')::int,tid,'قانون گردش کار اجرا شد');end if;
   if a?'notifyTeam' then perform desk_notice(person,tid,'قانون گردش کار اجرا شد') from members where team=(a->>'notifyTeam')::int;end if;
   if a?'task' then
     insert into activities(ticket,title,kind,person,due) values(tid,a->>'task','task',(a->>'person')::int,now()+make_interval(hours=>(a->>'hours')::int));
     perform desk_notice((a->>'person')::int,tid,'فعالیت جدید برای شما ثبت شد');
   end if;
   if a?'escalate' then update tickets set supervisor=(a->>'escalate')::int where id=tid;end if;
   if a?'approvers' and not exists(select from signoffs where ticket=tid and decided is null) then
     idx:=1;
     for step in select jsonb_array_elements_text(a->'approvers') loop
       insert into signoffs(ticket,selector,stage) values(tid,step,idx);
       if not coalesce((a->>'parallel')::boolean,false) then idx:=idx+1;end if;
     end loop;
     update tickets set approval='pending' where id=tid;
     if (a->>'pause')::boolean then insert into pauses(ticket) values(tid) on conflict do nothing;end if;
     perform alert_approvers(tid);
   end if;
   select * into t from tickets where id=tid;
   if a?'status' and not(t.approval='pending' and a->>'status' in ('resolved','closed')) then
     new_status:=a->>'status';
     update tickets set status=new_status,resolved_at=case when new_status in ('resolved','closed') then coalesce(resolved_at,now()) end,updated=now() where id=tid;
   end if;
   if a?'macro' and t.approval not in ('pending','rejected') and trigger_name in ('created','chat') then
     select replace(replace(replace(replace(m.body,'{{customer_name}}',o.name),'{{agent_name}}',u.name),'{{subject}}',t.subject),'{{ticket_id}}',tid::text)
       into reply from macros m,users o,users u where m.id=(a->>'macro')::int and m.active and o.id=t.owner and u.id=r.actor;
     if reply is not null then
       insert into messages(ticket,author,internal,body) values(tid,r.actor,false,reply);
       update tickets set answered=coalesce(answered,now()),status='waiting',updated=now() where id=tid;
       perform desk_notice(t.owner,tid,'پاسخ جدید دریافت کردید');
       insert into outbox(kind,payload) select t.channel,jsonb_build_object('to',address,'subject','Re: [#'||tid||'] '||t.subject,'text',reply,'ticket',tid) from destinations where ticket=tid and t.channel in ('sms','email','whatsapp','messenger');
     end if;
   end if;
   if r.stop then exit;end if;
 end loop;
end $$;
create or replace function desk_notice(recipient int,tid int,summary text) returns void language plpgsql as $$
declare target users; pref preferences;
begin
 if not visible_ticket(recipient,tid) then return;end if;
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
 if pref.sms then insert into outbox(kind,payload) select 'sms',jsonb_build_object('ticket',tid,'to',phone,'text',summary) from phonebook where person=recipient;end if;
end $$;
