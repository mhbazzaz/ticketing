import "reflect-metadata";
import { sql as statement } from "drizzle-orm";
import { Database } from "./core";
import { z } from "zod";

// This entry point only runs in the short-lived Compose migration container.
async function migrate() {
  const password = z
    .string()
    .regex(/^[A-Za-z0-9_-]{24,96}$/)
    .parse(process.env.APP_DB_PASSWORD);
  const pool = new Database();
  try {
    await pool.migrate();
    await pool.transaction(async (db) => {
      await db.execute(statement`select pg_advisory_xact_lock(716812)`);
      const exists = (
        await db.execute(
          statement`select 1 from pg_roles where rolname='desk_runtime'`,
        )
      ).rowCount;
      const verb = exists ? "ALTER" : "CREATE";
      const sql = (
        await db.execute<{ ddl: string }>(
          statement`select format('%s ROLE desk_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', ${verb}::text,${password}::text) as ddl`,
        )
      ).rows[0].ddl;
      await db.execute(statement.raw(sql));
      await db.execute(statement`grant usage on schema public to desk_runtime;
 revoke all privileges on users,sessions,tickets,messages,articles,rules,services,holidays,flows,surveys,answers,intake,destinations,outbox from desk_runtime;
 grant select,insert on users,sessions,tickets,messages,articles,rules,services,holidays,flows,surveys,answers,intake,destinations,outbox to desk_runtime;
 grant update on users,sessions,tickets,articles,rules,services,flows,surveys,intake,outbox to desk_runtime;
 grant delete on sessions,articles,rules,services,holidays,flows to desk_runtime;
 grant select,insert,update on companies,teams,shifts,members,service_routes,tags,ticket_tags,fields,field_values to desk_runtime;
 grant delete on members,tags,ticket_tags to desk_runtime;
 grant select,insert,update on macros,saved_views,watchers,activities,notices,preferences,closing_policy to desk_runtime;
 grant delete on macros,saved_views,watchers to desk_runtime;
 grant select,insert on missed_deadlines to desk_runtime;
 grant select,insert,update on viewing to desk_runtime;
 grant select,insert,update on portals,sections,collections,article_images,article_feedback,article_events,article_links to desk_runtime;
 grant select,update on branding to desk_runtime;
 grant select,insert,update on contracts,coverage,bulletins,resources to desk_runtime;
 grant delete on bulletins,resources to desk_runtime;
 grant select,insert,update,delete on engine_rules,pauses,skills,ticket_team to desk_runtime;
 grant select,insert,update on signoffs to desk_runtime;
 grant select,insert,update,delete on boards,calls to desk_runtime;
 grant select,insert,update,delete on integrations,mailboxes,visitors,phonebook to desk_runtime;
 grant select,insert,update,delete on tag_skills,availability,security_settings,units,custom_roles,access_rules,api_keys,endpoints,issues to desk_runtime;
grant select,insert,update,delete on audit_events to desk_runtime;
grant select,insert,update,delete on modules,records,menu_items,shared_fields,form_access,field_files,print_settings to desk_runtime;
grant select,insert,delete on oidc_requests to desk_runtime;
 grant select,insert,update,delete on oidc_links to desk_runtime;
 grant usage on all sequences in schema public to desk_runtime`);
    });
  } finally {
    await pool.onModuleDestroy();
  }
}
migrate().catch(() => {
  console.error(
    "Database initialization failed. Verify role permissions, migration state and configuration.",
  );
  process.exitCode = 1;
});
