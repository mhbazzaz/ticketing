// Runtime mappings of the PostgreSQL schema. DDL, indexes, checks and
// foreign keys are managed by the versioned migrations.
import { sql } from "drizzle-orm";
import {
  pgTable,
  primaryKey,
  serial,
  integer,
  text,
  boolean,
  jsonb,
  timestamp,
  date,
  customType,
  numeric,
  uuid,
} from "drizzle-orm/pg-core";
const int8 = customType<{ data: string; driverData: string }>({
  dataType: () => "bigint",
});
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
export const access_rules = pgTable("access_rules", {
  person: integer("person").notNull().primaryKey(),
  companies: integer("companies").array().notNull(),
  teams: integer("teams").array().notNull(),
  personal: boolean("personal").notNull(),
  managed: boolean("managed").notNull(),
});
export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  ticket: integer("ticket").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull(),
  person: integer("person").notNull(),
  due: timestamp("due", { withTimezone: true, mode: "date" }).notNull(),
  reminder: timestamp("reminder", { withTimezone: true, mode: "date" }),
  done: boolean("done")
    .notNull()
    .default(sql`false`),
});
export const answers = pgTable(
  "answers",
  {
    survey: integer("survey").notNull(),
    ticket: integer("ticket").notNull(),
    answers: jsonb("answers").notNull(),
    created: timestamp("created", { withTimezone: true, mode: "date" }).default(
      sql`now()`,
    ),
    source: text("source")
      .notNull()
      .default(sql`'portal'::text`),
    actor: integer("actor"),
    score: numeric("score"),
  },
  (t) => [primaryKey({ columns: [t.survey, t.ticket] })],
);
export const api_keys = pgTable("api_keys", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  digest: text("digest").notNull(),
  scopes: text("scopes").array().notNull(),
  last_used: timestamp("last_used", { withTimezone: true, mode: "date" }),
  revoked: boolean("revoked")
    .notNull()
    .default(sql`false`),
});
export const article_events = pgTable("article_events", {
  article: integer("article"),
  person: integer("person"),
  solved: boolean("solved").notNull(),
  created: timestamp("created", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
});
export const article_feedback = pgTable(
  "article_feedback",
  {
    article: integer("article").notNull(),
    person: integer("person").notNull(),
    helpful: boolean("helpful").notNull(),
    comment: text("comment"),
  },
  (t) => [primaryKey({ columns: [t.article, t.person] })],
);
export const article_images = pgTable("article_images", {
  article: integer("article").notNull().primaryKey(),
  mime: text("mime").notNull(),
  content: bytea("content").notNull(),
});
export const article_links = pgTable(
  "article_links",
  {
    ticket: integer("ticket").notNull(),
    article: integer("article").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.article] })],
);
export const articles = pgTable("articles", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  category: text("category").notNull(),
  author: integer("author"),
  state: text("state")
    .notNull()
    .default(sql`'published'::text`),
  visibility: text("visibility")
    .notNull()
    .default(sql`'customers'::text`),
  team: integer("team"),
  company: integer("company"),
  portal: integer("portal")
    .notNull()
    .default(sql`1`),
  section: integer("section"),
  collection: integer("collection"),
  slug: text("slug"),
  meta_title: text("meta_title"),
  description: text("description"),
  tags: text("tags")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  video: text("video"),
  review: text("review"),
});
export const audit_events = pgTable("audit_events", {
  id: int8("id")
    .default(sql`nextval('audit_events_id_seq')`)
    .primaryKey(),
  actor: integer("actor"),
  event: text("event").notNull(),
  ip: text("ip"),
  created: timestamp("created", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
});
export const availability = pgTable("availability", {
  person: integer("person").notNull().primaryKey(),
  online: boolean("online").notNull(),
});
export const boards = pgTable("boards", {
  id: serial("id").primaryKey(),
  owner: integer("owner").notNull(),
  name: text("name").notNull(),
  widgets: jsonb("widgets").notNull(),
  team: integer("team"),
  person: integer("person"),
  editable: boolean("editable")
    .notNull()
    .default(sql`false`),
  version: integer("version")
    .notNull()
    .default(sql`1`),
});
export const branding = pgTable("branding", {
  singleton: boolean("singleton")
    .notNull()
    .default(sql`true`)
    .primaryKey(),
  name: text("name")
    .notNull()
    .default(sql`'رسا'::text`),
  color: text("color"),
  logo: text("logo"),
  icon: text("icon"),
  greeting: text("greeting")
    .notNull()
    .default(sql`'ورود به میز پشتیبانی'::text`),
  contracts: boolean("contracts")
    .notNull()
    .default(sql`false`),
  sections: text("sections")
    .array()
    .notNull()
    .default(sql`'{knowledge,announcements,tickets,surveys}'::text[]`),
  complaint: integer("complaint"),
  purchase: text("purchase"),
});
export const bulletins = pgTable("bulletins", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  company: integer("company"),
  portal: integer("portal"),
  starts: date("starts").notNull(),
  ends: date("ends").notNull(),
});
export const calls = pgTable("calls", {
  id: serial("id").primaryKey(),
  external_id: text("external_id").notNull(),
  direction: text("direction").notNull(),
  caller: text("caller").notNull(),
  recipient: text("recipient").notNull(),
  agent: integer("agent"),
  duration: integer("duration"),
  ticket: integer("ticket"),
  recording: text("recording"),
  created: timestamp("created", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
});
export const closing_policy = pgTable("closing_policy", {
  singleton: boolean("singleton")
    .notNull()
    .default(sql`true`)
    .primaryKey(),
  resolved: integer("resolved"),
  waiting: integer("waiting"),
  actor: integer("actor"),
});
export const collections = pgTable("collections", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
});
export const companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  domains: text("domains")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  services: text("services")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});
export const contracts = pgTable("contracts", {
  id: serial("id").primaryKey(),
  company: integer("company").notNull(),
  starts: date("starts").notNull(),
  ends: date("ends").notNull(),
  quota: integer("quota"),
  used: integer("used")
    .notNull()
    .default(sql`0`),
});
export const coverage = pgTable(
  "coverage",
  {
    contract: integer("contract").notNull(),
    category: text("category").notNull(),
  },
  (t) => [primaryKey({ columns: [t.contract, t.category] })],
);
export const custom_roles = pgTable("custom_roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  permissions: text("permissions").array().notNull(),
});
export const destinations = pgTable("destinations", {
  ticket: integer("ticket").notNull().primaryKey(),
  address: text("address").notNull(),
});
export const endpoints = pgTable("endpoints", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  alias: text("alias").notNull(),
  events: text("events").array().notNull(),
  enabled: boolean("enabled").notNull(),
});
export const engine_rules = pgTable("engine_rules", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  actor: integer("actor").notNull(),
  event: text("event").notNull(),
  position: integer("position").notNull(),
  enabled: boolean("enabled").notNull(),
  stop: boolean("stop").notNull(),
  category: text("category"),
  conditions: jsonb("conditions").notNull(),
  actions: jsonb("actions").notNull(),
  last_agent: integer("last_agent"),
});
export const field_files = pgTable(
  "field_files",
  {
    ticket: integer("ticket").notNull(),
    field: integer("field").notNull(),
    content: bytea("content").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.field] })],
);
export const field_values = pgTable(
  "field_values",
  {
    ticket: integer("ticket").notNull(),
    field: integer("field").notNull(),
    answer: text("answer").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.field] })],
);
export const fields = pgTable("fields", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  required: boolean("required").notNull(),
  staff_only: boolean("staff_only").notNull(),
  options: text("options")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  hint: text("hint")
    .notNull()
    .default(sql`''::text`),
  legacy: boolean("legacy")
    .notNull()
    .default(sql`false`),
  preset: text("preset")
    .notNull()
    .default(sql`''::text`),
  logic: jsonb("logic"),
  viewers: text("viewers")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  editors: text("editors")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});
export const flows = pgTable("flows", {
  id: serial("id").primaryKey(),
  category: text("category"),
  priority: text("priority"),
  channel: text("channel"),
  agent: integer("agent"),
  approval: boolean("approval").default(sql`false`),
  escalate: integer("escalate"),
  enabled: boolean("enabled").default(sql`true`),
});
export const form_access = pgTable("form_access", {
  category: text("category").notNull().primaryKey(),
  roles: text("roles").array().notNull(),
  companies: integer("companies").array().notNull(),
});
export const holidays = pgTable("holidays", {
  day: date("day").notNull().primaryKey(),
});
export const intake = pgTable(
  "intake",
  {
    channel: text("channel").notNull(),
    external_id: text("external_id").notNull(),
    ticket: integer("ticket"),
  },
  (t) => [primaryKey({ columns: [t.channel, t.external_id] })],
);
export const integrations = pgTable("integrations", {
  singleton: boolean("singleton")
    .notNull()
    .default(sql`true`)
    .primaryKey(),
  sms: text("sms")
    .notNull()
    .default(sql`'twilio'::text`),
  pbx: boolean("pbx")
    .notNull()
    .default(sql`false`),
  messenger: boolean("messenger")
    .notNull()
    .default(sql`false`),
  origins: text("origins")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  widget: jsonb("widget")
    .notNull()
    .default(
      sql`'{"side": "right", "agent": "پشتیبانی", "color": "#235593", "label": "گفتگو", "service": true, "greeting": "چطور کمک کنیم؟", "identified": false}'::jsonb`,
    ),
  template: text("template")
    .notNull()
    .default(sql`'{{message}}'::text`),
});
export const issues = pgTable("issues", {
  id: serial("id").primaryKey(),
  ticket: integer("ticket").notNull(),
  url: text("url"),
  title: text("title").notNull(),
  actor: integer("actor"),
});
export const macros = pgTable("macros", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  category: text("category"),
  tags: text("tags")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  active: boolean("active")
    .notNull()
    .default(sql`true`),
});
export const mailboxes = pgTable("mailboxes", {
  id: serial("id").primaryKey(),
  alias: text("alias").notNull(),
  category: text("category").notNull(),
  team: integer("team"),
  enabled: boolean("enabled")
    .notNull()
    .default(sql`true`),
  last_check: timestamp("last_check", { withTimezone: true, mode: "date" }),
  problem: boolean("problem"),
});
export const members = pgTable(
  "members",
  {
    team: integer("team").notNull(),
    person: integer("person").notNull(),
  },
  (t) => [primaryKey({ columns: [t.team, t.person] })],
);
export const menu_items = pgTable(
  "menu_items",
  {
    role: text("role").notNull(),
    section: integer("section").notNull(),
    label: text("label").notNull(),
    position: integer("position").notNull(),
    hidden: boolean("hidden").notNull(),
  },
  (t) => [primaryKey({ columns: [t.role, t.section] })],
);
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  ticket: integer("ticket").notNull(),
  author: integer("author").notNull(),
  body: text("body").notNull(),
  internal: boolean("internal")
    .notNull()
    .default(sql`false`),
  created: timestamp("created", { withTimezone: true, mode: "date" }).default(
    sql`now()`,
  ),
  filename: text("filename"),
  attachment: bytea("attachment"),
});
export const migrations = pgTable("migrations", {
  version: text("version").notNull().primaryKey(),
  applied: timestamp("applied", { withTimezone: true, mode: "date" }).default(
    sql`now()`,
  ),
});
export const missed_deadlines = pgTable(
  "missed_deadlines",
  {
    ticket: integer("ticket").notNull(),
    deadline: timestamp("deadline", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.deadline] })],
);
export const modules = pgTable("modules", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  fields: text("fields").array().notNull(),
  readers: text("readers").array().notNull(),
  writers: text("writers").array().notNull(),
});
export const notices = pgTable("notices", {
  id: serial("id").primaryKey(),
  person: integer("person").notNull(),
  ticket: integer("ticket").notNull(),
  body: text("body").notNull(),
  created: timestamp("created", { withTimezone: true, mode: "date" }).default(
    sql`now()`,
  ),
  seen: boolean("seen").default(sql`false`),
});
export const oidc_links = pgTable("oidc_links", {
  person: integer("person").notNull().primaryKey(),
  issuer: text("issuer").notNull(),
  subject: text("subject").notNull(),
});
export const oidc_requests = pgTable("oidc_requests", {
  digest: text("digest").notNull().primaryKey(),
  state: text("state").notNull(),
  nonce: text("nonce").notNull(),
  verifier: text("verifier").notNull(),
  expires: timestamp("expires", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`(now() + '00:05:00'::interval)`),
});
export const outbox = pgTable("outbox", {
  id: int8("id")
    .default(sql`nextval('outbox_id_seq')`)
    .primaryKey(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").notNull(),
  attempts: integer("attempts")
    .notNull()
    .default(sql`0`),
  available: timestamp("available", {
    withTimezone: true,
    mode: "date",
  }).default(sql`now()`),
  sent: timestamp("sent", { withTimezone: true, mode: "date" }),
  failed: boolean("failed")
    .notNull()
    .default(sql`false`),
  lease: uuid("lease"),
  receipt: text("receipt"),
  delivery: text("delivery"),
});
export const pauses = pgTable("pauses", {
  ticket: integer("ticket").notNull().primaryKey(),
  started: timestamp("started", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
});
export const phonebook = pgTable("phonebook", {
  person: integer("person").notNull().primaryKey(),
  phone: text("phone").notNull(),
});
export const portals = pgTable("portals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  company: integer("company"),
});
export const preferences = pgTable("preferences", {
  person: integer("person").notNull().primaryKey(),
  mail: boolean("mail")
    .notNull()
    .default(sql`false`),
  inbox: boolean("inbox")
    .notNull()
    .default(sql`true`),
  sms: boolean("sms")
    .notNull()
    .default(sql`false`),
});
export const print_settings = pgTable("print_settings", {
  singleton: boolean("singleton")
    .notNull()
    .default(sql`true`)
    .primaryKey(),
  fields: integer("fields")
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  attributes: text("attributes")
    .array()
    .notNull()
    .default(sql`'{category,status,priority,created}'::text[]`),
});
export const records = pgTable("records", {
  id: serial("id").primaryKey(),
  module: integer("module").notNull(),
  content: jsonb("content").notNull(),
  ticket: integer("ticket"),
  company: integer("company"),
  author: integer("author"),
});
export const resources = pgTable("resources", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  filename: text("filename").notNull(),
  content: bytea("content").notNull(),
  company: integer("company"),
});
export const rules = pgTable("rules", {
  category: text("category").notNull().primaryKey(),
  agent: integer("agent").notNull(),
  hours: integer("hours").notNull(),
  followup: integer("followup")
    .notNull()
    .default(sql`8`),
  resolution: integer("resolution")
    .notNull()
    .default(sql`72`),
  calendar: boolean("calendar").default(sql`false`),
});
export const saved_views = pgTable("saved_views", {
  id: serial("id").primaryKey(),
  owner: integer("owner").notNull(),
  name: text("name").notNull(),
  team: integer("team"),
  filters: jsonb("filters").notNull(),
  columns: text("columns").array().notNull(),
  pinned: boolean("pinned")
    .notNull()
    .default(sql`false`),
});
export const sections = pgTable("sections", {
  id: serial("id").primaryKey(),
  portal: integer("portal").notNull(),
  parent: integer("parent"),
  name: text("name").notNull(),
  position: integer("position").notNull(),
});
export const security_settings = pgTable("security_settings", {
  singleton: boolean("singleton")
    .notNull()
    .default(sql`true`)
    .primaryKey(),
  minimum: integer("minimum")
    .notNull()
    .default(sql`10`),
  complex: boolean("complex")
    .notNull()
    .default(sql`false`),
  expiry: integer("expiry")
    .notNull()
    .default(sql`0`),
  sessions: integer("sessions")
    .notNull()
    .default(sql`0`),
  attempts: integer("attempts")
    .notNull()
    .default(sql`8`),
  ips: text("ips")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  extensions: text("extensions")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  mime: text("mime")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  retention: integer("retention")
    .notNull()
    .default(sql`365`),
  directory: boolean("directory")
    .notNull()
    .default(sql`false`),
});
export const service_routes = pgTable("service_routes", {
  category: text("category").notNull().primaryKey(),
  team: integer("team"),
  shift: integer("shift"),
});
export const services = pgTable("services", {
  category: text("category").notNull().primaryKey(),
  description: text("description").notNull(),
  field: text("field")
    .notNull()
    .default(sql`''::text`),
});
export const sessions = pgTable("sessions", {
  token: text("token").notNull().primaryKey(),
  uid: integer("uid").notNull(),
  expires: timestamp("expires", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`(now() + '12:00:00'::interval)`),
});
export const shared_fields = pgTable(
  "shared_fields",
  {
    field: integer("field").notNull(),
    category: text("category").notNull(),
  },
  (t) => [primaryKey({ columns: [t.field, t.category] })],
);
export const shifts = pgTable("shifts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  zone: text("zone").notNull(),
  week: jsonb("week")
    .$type<import("@desk/contracts").Shift["week"]>()
    .notNull(),
});
export const signoffs = pgTable("signoffs", {
  id: serial("id").primaryKey(),
  ticket: integer("ticket").notNull(),
  stage: integer("stage").notNull(),
  selector: text("selector").notNull(),
  actor: integer("actor"),
  approved: boolean("approved"),
  comment: text("comment"),
  decided: timestamp("decided", { withTimezone: true, mode: "date" }),
});
export const skills = pgTable(
  "skills",
  {
    person: integer("person").notNull(),
    category: text("category").notNull(),
  },
  (t) => [primaryKey({ columns: [t.person, t.category] })],
);
export const surveys = pgTable("surveys", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  questions: jsonb("questions")
    .$type<import("../surveys/surveys.dto").Survey["questions"]>()
    .notNull(),
  active: boolean("active").default(sql`true`),
});
export const tag_skills = pgTable(
  "tag_skills",
  {
    person: integer("person").notNull(),
    tag: integer("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.person, t.tag] })],
);
export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull(),
});
export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  lead: integer("lead"),
  shift: integer("shift"),
});
export const ticket_tags = pgTable(
  "ticket_tags",
  {
    ticket: integer("ticket").notNull(),
    tag: integer("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.tag] })],
);
export const ticket_team = pgTable("ticket_team", {
  ticket: integer("ticket").notNull().primaryKey(),
  team: integer("team").notNull(),
});
export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  subject: text("subject").notNull(),
  owner: integer("owner").notNull(),
  agent: integer("agent"),
  category: text("category").notNull(),
  priority: text("priority").notNull(),
  status: text("status")
    .notNull()
    .default(sql`'open'::text`),
  channel: text("channel")
    .notNull()
    .default(sql`'portal'::text`),
  created: timestamp("created", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
  updated: timestamp("updated", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
  due: timestamp("due", { withTimezone: true, mode: "date" }).notNull(),
  answered: timestamp("answered", { withTimezone: true, mode: "date" }),
  score: integer("score"),
  followup: integer("followup")
    .notNull()
    .default(sql`8`),
  next_due: timestamp("next_due", { withTimezone: true, mode: "date" }),
  resolve_due: timestamp("resolve_due", { withTimezone: true, mode: "date" }),
  resolved_at: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
  missed_replies: integer("missed_replies")
    .notNull()
    .default(sql`0`),
  approval: text("approval").default(sql`'none'::text`),
  escalated: timestamp("escalated", { withTimezone: true, mode: "date" }),
  supervisor: integer("supervisor"),
  calendar: boolean("calendar").default(sql`false`),
  version: integer("version")
    .notNull()
    .default(sql`1`),
});
export const units = pgTable("units", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  parent: integer("parent"),
  manager: integer("manager"),
});
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  password: text("password").notNull(),
  role: text("role").$type<import("@desk/contracts").User["role"]>().notNull(),
  permissions: text("permissions")
    .array()
    .notNull()
    .default(sql`'{tickets,assign,publish,reports}'::text[]`),
  mfa: text("mfa"),
  pending: text("pending"),
  last_step: int8("last_step"),
  recovery: text("recovery"),
  recovery_until: timestamp("recovery_until", {
    withTimezone: true,
    mode: "date",
  }),
  company: integer("company")
    .notNull()
    .default(sql`1`),
  failures: integer("failures")
    .notNull()
    .default(sql`0`),
  locked: timestamp("locked", { withTimezone: true, mode: "date" }),
  password_date: timestamp("password_date", {
    withTimezone: true,
    mode: "date",
  })
    .notNull()
    .default(sql`now()`),
  unit: integer("unit"),
  profile: integer("profile"),
  directory_dn: text("directory_dn"),
  active: boolean("active")
    .notNull()
    .default(sql`true`),
});
export const viewing = pgTable("viewing", {
  person: integer("person").notNull().primaryKey(),
  ticket: integer("ticket").notNull(),
  touched: timestamp("touched", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`now()`),
});
export const visitors = pgTable("visitors", {
  ticket: integer("ticket").notNull().primaryKey(),
  hash: text("hash").notNull(),
  origin: text("origin").notNull(),
  email: text("email"),
  blocked: boolean("blocked")
    .notNull()
    .default(sql`false`),
  archived: boolean("archived")
    .notNull()
    .default(sql`false`),
  expires: timestamp("expires", { withTimezone: true, mode: "date" })
    .notNull()
    .default(sql`(now() + '30 days'::interval)`),
});
export const watchers = pgTable(
  "watchers",
  {
    ticket: integer("ticket").notNull(),
    person: integer("person").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ticket, t.person] })],
);
