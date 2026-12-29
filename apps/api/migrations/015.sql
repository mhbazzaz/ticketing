alter table fields add preset text not null default '',add logic jsonb,add viewers text[] not null default '{}',add editors text[] not null default '{}';
create table shared_fields(field int references fields on delete cascade,category text references services on update cascade on delete cascade,primary key(field,category));
create table form_access(category text primary key references services on update cascade on delete cascade,roles text[] not null,companies int[] not null);
create table field_files(ticket int,field int,content bytea not null,primary key(ticket,field),foreign key(ticket,field) references field_values on delete cascade);
create table menu_items(role text,section int,label text not null,position int not null,hidden boolean not null,primary key(role,section));
create table print_settings(singleton boolean primary key default true check(singleton),fields int[] not null default '{}',attributes text[] not null default '{category,status,priority,created}');
insert into print_settings default values;
create table modules(id serial primary key,name text unique not null,fields text[] not null,readers text[] not null,writers text[] not null);
create table records(id serial primary key,module int not null references modules,content jsonb not null,ticket int references tickets,company int references companies,author int references users);
create index module_records on records(module,id desc);
create function has_role(uid int,roles text[]) returns boolean language sql stable as $$
 select exists(select from users where id=uid and (role='admin' or cardinality(roles)=0 or role=any(roles) or ('profile:'||profile)=any(roles)))
$$;
create function field_allowed(uid int,fid int,editing boolean) returns boolean language sql stable as $$
 select exists(select from fields f,users u where u.id=uid and f.id=fid and (not f.staff_only or u.role<>'customer') and has_role(uid,f.viewers) and (not editing or has_role(uid,f.editors)))
$$;
create function form_allowed(uid int,client int,service text) returns boolean language sql stable as $$
 select not exists(select from form_access f join users c on c.id=client where f.category=service and
 (not has_role(uid,f.roles) or (cardinality(f.companies)>0 and not c.company=any(f.companies))))
$$;
