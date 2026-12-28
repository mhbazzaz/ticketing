create table if not exists users(id serial primary key,name text not null,email text unique not null,password text not null,role text not null check(role in ('customer','admin','agent')));
create table if not exists sessions(token text primary key,uid int references users not null,expires timestamptz not null default now()+interval '12 hours');
create table if not exists tickets(
 id serial primary key,subject text not null,owner int not null references users,agent int references users,
 category text not null,priority text not null,status text not null default 'open',channel text not null default 'portal',
 created timestamptz not null default now(),updated timestamptz not null default now(),due timestamptz not null,answered timestamptz,score int check(score between 1 and 5));
create index if not exists queue on tickets(updated desc);
create index if not exists customer_queue on tickets(owner,updated desc);
create table if not exists messages(id serial primary key,ticket int not null references tickets,author int not null references users,body text not null,internal boolean not null default false,created timestamptz default now(),filename text,attachment bytea);
create index if not exists thread on messages(ticket,id);
create table if not exists articles(id serial primary key,title text unique not null,body text not null,category text not null);
create table if not exists rules(category text primary key,agent int not null references users,hours int not null check(hours between 1 and 720));
alter table rules add column if not exists followup int not null default 8 check(followup between 1 and 720);
alter table rules add column if not exists resolution int not null default 72 check(resolution between 1 and 8760);
alter table tickets add column if not exists followup int not null default 8;
alter table tickets add column if not exists next_due timestamptz;
alter table tickets add column if not exists resolve_due timestamptz;
alter table tickets add column if not exists resolved_at timestamptz;
alter table tickets add column if not exists missed_replies int not null default 0;
create table if not exists services(category text primary key,description text not null,field text not null default '');
insert into services(category,description) values ('مالی','پرداخت، صورت‌حساب و بازگشت وجه'),('فنی','خطا یا اختلال در سامانه'),('حساب کاربری','ورود و دسترسی به حساب'),('سفارش','پیگیری خرید و ارسال'),('سایر','درخواست‌های دیگر') on conflict do nothing;
