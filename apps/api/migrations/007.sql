create table missed_deadlines(ticket int references tickets,deadline timestamptz,primary key(ticket,deadline));
create index unresolved_deadlines on tickets(least(case when answered is null then due end,next_due,resolve_due),id)
 where status not in ('resolved','closed');
