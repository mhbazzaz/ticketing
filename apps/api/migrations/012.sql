alter table answers add source text not null default 'portal' check(source in ('phone','portal')),add actor int references users,add score numeric;
create table boards(id serial primary key,owner int not null references users,name text not null,widgets jsonb not null,team int references teams,person int references users,editable boolean not null default false,version int not null default 1);
create table calls(id serial primary key,external_id text unique not null,direction text not null,caller text not null,recipient text not null,agent int references users,duration int,ticket int references tickets,recording text,created timestamptz not null default now());
create index calls_created on calls(created);
