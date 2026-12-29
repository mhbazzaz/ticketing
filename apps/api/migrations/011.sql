create table engine_rules(id serial primary key,name text not null,actor int not null references users,event text not null,position int not null,
 enabled boolean not null,stop boolean not null,category text references services on update cascade on delete cascade,conditions jsonb not null,actions jsonb not null,last_agent int references users);
create index engine_order on engine_rules(event,position,id) where enabled;
create table skills(person int references users,category text references services on update cascade on delete cascade,primary key(person,category));
create table signoffs(id serial primary key,ticket int not null references tickets,stage int not null,selector text not null,actor int references users,approved boolean,comment text,decided timestamptz);
create index signoff_pending on signoffs(ticket,stage) where decided is null;
create table pauses(ticket int primary key references tickets,started timestamptz not null default now());
create table ticket_team(ticket int primary key references tickets,team int not null references teams);
create index team_tickets on ticket_team(team,ticket);

create function staff_matches(uid int,selector text) returns boolean language sql stable as $$
 select exists(select from users u where u.id=uid and (role='admin' or (role='agent' and 'approve'=any(permissions) and 'tickets'=any(permissions))) and
 (selector='role:'||u.role or selector='user:'||u.id or exists(select from members where person=u.id and selector='team:'||team)))
$$;

create function alert_approvers(tid int) returns void language sql as $$
 select desk_notice(u.id,tid,'درخواست در انتظار تأیید') from users u where exists(
 select from signoffs s where s.ticket=tid and s.decided is null and s.stage=(select min(stage) from signoffs where ticket=tid and decided is null) and staff_matches(u.id,s.selector))
$$;

create function working_now(service_name text) returns boolean language plpgsql stable as $$
declare s shifts; d timestamp; slot jsonb;
begin
 select sh.* into s from service_routes r left join teams t on t.id=r.team join shifts sh on sh.id=coalesce(r.shift,t.shift) where r.category=service_name;
 d:=now() at time zone coalesce(s.zone,'Asia/Tehran');
 if exists(select from holidays where day=d::date) then return false;end if;
 if s.id is null then return extract(dow from d) not in (4,5) and d::time>=time '09:00' and d::time<time '17:00';end if;
 slot:=s.week->(extract(dow from d)::int::text);
 return coalesce(d::time>=(slot->>0)::time and d::time<(slot->>1)::time,false);
end $$;

-- Existing simple flows still route before insertion. Extended rules run once per source event.
create function run_engine(tid int,trigger_name text) returns void language plpgsql as $$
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
   target_team:=(a->>'team')::int;
   if target_team is not null then
     insert into ticket_team values(tid,target_team) on conflict(ticket) do update set team=excluded.team;
   end if;
   if a?'strategy' or a?'agent' or a?'team' then
     select last_agent into picked from engine_rules where id=r.id for update;
     reason:=coalesce(a->>'strategy','fixed');
     select u.id into picked from users u where (u.role='admin' or (u.role='agent' and 'tickets'=any(u.permissions))) and
       (target_team is null or exists(select from members where team=target_team and person=u.id))
       order by case when reason='fixed' and u.id=(a->>'agent')::int then 0 else 1 end,
       case when reason='skill' and exists(select from skills where category=t.category and person=u.id) then 0 else 1 end,
       case when reason='round_robin' and u.id<=coalesce(picked,0) then 1 else 0 end,
       case when reason in ('skill','least_open') then (select count(*) from tickets where agent=u.id and status not in ('resolved','closed')) else 0 end,u.id limit 1;
     if picked is null then select min(id) into picked from users where role='admin'; end if;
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
       insert into outbox(kind,payload) select t.channel,jsonb_build_object('to',address,'subject','Re: [#'||tid||'] '||t.subject,'text',reply,'ticket',tid) from destinations where ticket=tid and t.channel in ('sms','email','whatsapp');
     end if;
   end if;
   if r.stop then exit;end if;
 end loop;
end $$;
create function survey_trigger() returns trigger language plpgsql as $$
begin perform run_engine(new.ticket,'survey');return new;end $$;
create trigger automate_survey after insert on answers for each row execute function survey_trigger();
create function breach_trigger() returns trigger language plpgsql as $$
begin perform run_engine(new.ticket,'breach');return new;end $$;
create trigger automate_breach after insert on missed_deadlines for each row execute function breach_trigger();
