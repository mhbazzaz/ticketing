create table integrations(singleton boolean primary key default true check(singleton), sms text not null default 'twilio',pbx boolean not null default false,messenger boolean not null default false,origins text[] not null default '{}',widget jsonb not null default '{"label":"گفتگو","side":"right","greeting":"چطور کمک کنیم؟","agent":"پشتیبانی","service":true,"identified":false,"color":"#235593"}',template text not null default '{{message}}');
insert into integrations default values;
create table mailboxes(id serial primary key,alias text unique not null,category text references services on update cascade on delete cascade not null,team int references teams,enabled boolean not null default true,last_check timestamptz,problem boolean);
create table visitors(ticket int primary key references tickets,hash text unique not null,origin text not null,email text,blocked boolean not null default false,archived boolean not null default false,expires timestamptz not null default now()+interval '30 days');
create index chats_live on tickets(updated desc) where channel='chat';
create table phonebook(person int primary key references users,phone text unique not null);
alter table preferences add sms boolean not null default false;
alter table outbox add receipt text,add delivery text;
create index pending_receipts on outbox(receipt) where delivery='pending';
create or replace function desk_notice(recipient int,tid int,summary text) returns void language plpgsql as $$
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
 if pref.sms then insert into outbox(kind,payload) select 'sms',jsonb_build_object('ticket',tid,'to',phone,'text',summary) from phonebook where person=recipient;end if;
end $$;
