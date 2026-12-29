create table oidc_requests(digest text primary key,state text not null,nonce text not null,verifier text not null,expires timestamptz not null default now()+interval '5 minutes');
create index oidc_expiry on oidc_requests(expires);
create table oidc_links(person int primary key references users,issuer text not null,subject text not null,unique(issuer,subject));
create index watcher_inbox on watchers(person,ticket);
create index ticket_activity_open on activities(due,ticket) where not done;
create index agent_sessions on sessions(uid,expires desc);
create index blocked_chat on visitors(origin,lower(email)) where blocked;
create index article_event_time on article_events(created);
create index ticket_service_updated on tickets(category,updated desc,id desc);
create index ticket_resolution on tickets(resolved_at) where resolved_at is not null;
create function service_scope_rename() returns trigger language plpgsql as $$
begin
 if new.category<>old.category then
 update companies set services=array_replace(services,old.category,new.category) where old.category=any(services);
 end if;
 return new;
end $$;
create trigger service_scope after update of category on services for each row execute function service_scope_rename();
update users set permissions='{}' where role='customer';
create function base_customer() returns trigger language plpgsql as $$
begin
 if new.role='customer' then new.permissions:='{}';end if;
 return new;
end $$;
create trigger customer_rights before insert or update of role,permissions on users for each row execute function base_customer();
create function restricted_agent(uid int) returns boolean language sql stable as $$
select exists(select from access_rules where person=uid and (cardinality(companies)>0 or cardinality(teams)>0 or personal or managed))
$$;
