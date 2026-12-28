create index articles_category_latest on articles(category,id desc);
create index staff_name on users(name,id) where role!='customer';
create index outbox_ready on outbox(available,id) where sent is null and not failed;
drop index pending_outbox;
