create table portals(id serial primary key,name text unique not null,color text not null,company int references companies);
insert into portals(name,color) values('مرکز راهنما','#1c4e7a');
create table sections(id serial primary key,portal int not null references portals,parent int references sections,name text not null,position int not null);
create table collections(id serial primary key,name text unique not null);
alter table articles add author int references users,add state text not null default 'published',
 add visibility text not null default 'customers',add team int references teams,add company int references companies,
 add portal int not null default 1 references portals,add section int references sections,add collection int references collections,
 add slug text unique,add meta_title text,add description text,add tags text[] not null default '{}',add video text,add review text;
update articles set slug='article-'||id;
create index knowledge_access on articles(state,visibility,portal);
create table article_images(article int primary key references articles on delete cascade,mime text not null,content bytea not null);
create table article_feedback(article int references articles on delete cascade,person int references users,helpful boolean not null,comment text,primary key(article,person));
create table article_events(article int references articles on delete cascade,person int references users,solved boolean not null,created timestamptz not null default now());
create index deflection on article_events(article,solved);
create table article_links(ticket int references tickets,article int references articles on delete cascade,primary key(ticket,article));
