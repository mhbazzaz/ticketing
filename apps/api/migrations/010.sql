create table branding(singleton boolean primary key default true check(singleton),name text not null default 'رسا',color text,logo text,icon text,greeting text not null default 'ورود به میز پشتیبانی',
 contracts boolean default false not null,sections text[] default '{knowledge,announcements,tickets,surveys}' not null,
 complaint int references tags on delete set null,purchase text references services on update cascade on delete set null);
insert into branding default values;
create table contracts(id serial primary key,company int not null references companies,starts date not null,ends date not null,quota int check(quota>0),used int not null default 0,check(ends>=starts));
create index active_contracts on contracts(company,ends,starts);
create table coverage(contract int references contracts,category text references services on update cascade,primary key(contract,category));
create table bulletins(id serial primary key,title text not null,body text not null,company int references companies,portal int references portals,starts date not null,ends date not null,check(ends>=starts));
create table resources(id serial primary key,title text not null,filename text not null,content bytea not null,company int references companies);
create function branded_mail() returns trigger language plpgsql as $$
begin
 if new.kind='email' then
 new.payload:=new.payload||jsonb_build_object('brand',(select jsonb_build_object('name',name,'color',color,'logo',logo) from branding));
 end if;
 return new;
end $$;
create trigger mail_brand before insert on outbox for each row execute function branded_mail();
