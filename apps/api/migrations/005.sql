-- Service names are editable. A workflow must follow its parent atomically.
alter table flows drop constraint flows_category_fkey,
 add constraint flows_category_fkey foreign key(category) references services(category) on update cascade;

create table companies(id serial primary key,name text unique not null);
insert into companies(name) values ('سازمان پیش‌فرض');
alter table users add company int not null default 1 references companies;
create index users_company on users(company);
create table shifts(id serial primary key,name text unique not null,zone text not null,week jsonb not null);
create table teams(id serial primary key,name text unique not null,lead int references users,shift int references shifts);
create table members(team int references teams on delete cascade,person int references users,primary key(team,person));
create index members_person on members(person,team);
create table service_routes(category text primary key references services on update cascade on delete cascade,
 team int references teams,shift int references shifts);
create table tags(id serial primary key,name text unique not null,color text not null check(color ~ '^#[0-9a-fA-F]{6}$'));
create table ticket_tags(ticket int references tickets,tag int references tags on delete cascade,primary key(ticket,tag));
create index tag_lookup on ticket_tags(tag,ticket);
create table fields(id serial primary key,category text references services on update cascade on delete cascade not null,
 name text not null,kind text not null,required boolean not null,staff_only boolean not null,
 options text[] not null default '{}',hint text not null default '',legacy boolean not null default false,unique(category,name,legacy));
create table field_values(ticket int references tickets,field int references fields,answer text not null,primary key(ticket,field));
create index values_lookup on field_values(field,ticket);
insert into fields(category,name,kind,required,staff_only,legacy)
 select category,field,'text',true,false,true from services where field<>'';
insert into field_values
 select t.id,f.id,substr(split_part(m.body,E'\n',1),length(f.name)+4)
 from tickets t join fields f using(category)
 join lateral (select body from messages where ticket=t.id and not internal order by id limit 1) m on true
 where starts_with(m.body,f.name||' — ');

-- Local shift boundaries, actual elapsed work within each interval.
create function service_deadline(origin timestamptz,h int,business boolean,service_name text)
returns timestamptz language plpgsql stable as $$
declare s shifts; d date; slot jsonb; a timestamptz; b timestamptz; remaining interval:=make_interval(hours=>h);
begin
 select sh.* into s from service_routes r left join teams t on t.id=r.team
 join shifts sh on sh.id=coalesce(r.shift,t.shift) where r.category=service_name;
 if not found then return deadline(origin,h,business); end if;
 d:=(origin at time zone s.zone)::date;
 loop
   slot:=s.week->(extract(dow from d)::int::text);
   if slot is not null and not exists(select from holidays where day=d) then
     a:=greatest(origin,(d+(slot->>0)::time) at time zone s.zone);
     b:=(d+(slot->>1)::time) at time zone s.zone;
     if b>a then
       if b-a>=remaining then return a+remaining; end if;
       remaining:=remaining-(b-a);
     end if;
   end if;
   d:=d+1;
 end loop;
end $$;
create function apply_service_shift() returns trigger language plpgsql as $$
declare r rules;
begin
 if exists(select from service_routes x left join teams g on g.id=x.team where x.category=new.category and coalesce(x.shift,g.shift) is not null) then
   select * into r from rules where category=new.category;
   new.due:=service_deadline(new.created,coalesce(r.hours,extract(epoch from new.due-new.created)::int/3600),false,new.category);
   new.resolve_due:=service_deadline(new.created,coalesce(r.resolution,72),false,new.category);
 end if;
 return new;
end $$;
create trigger shift_routing before insert on tickets for each row execute function apply_service_shift();

create function sync_legacy_field() returns trigger language plpgsql as $$
begin
 if new.field<>'' then
  insert into fields(category,name,kind,required,staff_only,legacy)
  values(new.category,new.field,'text',true,false,true) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger service_field after insert or update of field on services for each row execute function sync_legacy_field();
