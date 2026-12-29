export type User = {
  id: number;
  name: string;
  role: "admin" | "agent" | "customer";
  email: string;
  permissions?: string[];
  mfa_enabled?: boolean;
};
export type Ticket = {
  tags?: number[];
  answers?: FieldAnswer[];
  version: number;
  id: number;
  subject: string;
  customer: string;
  owner: number;
  agent: number | null;
  priority: string;
  status: string;
  category: string;
  updated: string;
  due: string;
  score: number | null;
  answered: string | null;
  created: string;
  channel: string;
  next_due: string | null;
  resolve_due: string | null;
  resolved_at: string | null;
  missed_replies: number;
  approval: string;
  escalated: string | null;
};
export type Entry = {
  id: number;
  name: string;
  body: string;
  internal: boolean;
  created: string;
  filename: string | null;
  author: number;
};
export type Article = {
  tags: string[];
  slug: string;
  image: boolean;
  video?: string;
  state?: "draft" | "review" | "published" | "archived";
  visibility?: string;
  review?: string;
  author?: number;
  company?: number;
  team?: number;
  portal: number;
  section?: number;
  collection?: number;
  meta_title?: string;
  description?: string;
  portal_name?: string;
  color?: string;
  id: number;
  title: string;
  body: string;
  category: string;
};
export type Rule = {
  category: string;
  agent: number;
  hours: number;
  followup: number;
  resolution: number;
  calendar: boolean;
};
export type Service = { category: string; description: string; field: string };

export type TicketPage = { items: Ticket[]; next: string | null };

export type Named = { id: number; name: string };
export type Tag = Named & { color: string };
export type Shift = Named & {
  zone: string;
  week: Record<string, [string, string]>;
};
export type Team = Named & {
  lead: number | null;
  members: number[];
  shift: number | null;
};
export type ServiceRoute = {
  category: string;
  team: number | null;
  shift: number | null;
};
export type IntakeField = Named & {
  category: string;
  kind:
    | "text"
    | "number"
    | "select"
    | "textarea"
    | "multi"
    | "checkbox"
    | "date"
    | "file";
  preset?: string;
  logic?: { field: number; value: string; action: "show" | "hide" | "require" };
  editable?: boolean;
  required: boolean;
  staff_only: boolean;
  hint: string;
  options: string[];
};
export type Organization = {
  companies: (Named & { domains?: string[]; services?: string[] })[];
  teams: Team[];
  shifts: Shift[];
  routes: ServiceRoute[];
  customers: (Named & { company: number })[];
};
export type FieldAnswer = {
  id?: number;
  file?: boolean;
  name: string;
  answer: string;
};
export type Macro = {
  id: number;
  title: string;
  body: string;
  category: string | null;
  tags: string[];
  active: boolean;
};
export type SavedView = Named & {
  owner: number;
  filters: Record<string, string | number>;
  team: number | null;
  columns: string[];
  pinned: boolean;
};
export type ViewLibrary = {
  views: SavedView[];
  teams: Named[];
  companies: (Named & { domains?: string[]; services?: string[] })[];
};
export type Activity = {
  id: number;
  ticket: number;
  title: string;
  kind: "task" | "call" | "meeting";
  person: number;
  due: string;
  reminder: string | null;
  done: boolean;
};
export type Collaboration = { watchers: number[]; activities: Activity[] };
export type Notice = {
  id: number;
  ticket: number;
  body: string;
  seen: boolean;
  created: string;
};
export type NotificationFeed = {
  sms: boolean;
  items: Notice[];
  mail: boolean;
  inbox: boolean;
};
export type ClosingPolicy = { resolved: number | null; waiting: number | null };
export type KnowledgeSection = Named & {
  portal: number;
  parent: number | null;
  position: number;
};
export type Catalog = {
  sections: KnowledgeSection[];
  portals: (Named & { color: string })[];
  collections: Named[];
  teams: Named[];
  companies: (Named & { domains?: string[]; services?: string[] })[];
};
export type ArticleStats = {
  id: number;
  title: string;
  negative: number;
  positive: number;
  seen: number;
  solved: number;
};
export type Branding = {
  sso?: boolean;
  name: string;
  greeting: string;
  color: string | null;
  logo: string | null;
  icon: string | null;
};
export type PortalHome = {
  policy: {
    contracts: boolean;
    complaint: boolean | number | null;
    purchase: string | null;
    sections: string[];
  };
  notices: {
    id: number;
    title: string;
    body: string;
    portal: number | null;
    starts: string;
    ends: string;
  }[];
  files: { id: number; title: string; filename: string }[];
  plans: {
    id: number;
    company: number | null;
    categories: string[];
    quota: number | null;
    used: number;
    remaining: number;
    starts: string;
    ends: string;
  }[];
};
export type EngineRule = Named & {
  position: number;
  event: string;
  category: string | null;
  enabled: boolean;
  stop: boolean;
  conditions: Record<string, unknown>;
  actions: Record<string, unknown>;
};
export type EngineConfig = {
  hooks: Named[];
  rules: EngineRule[];
  skills: { person: number; category: string }[];
};
export type ApprovalStep = {
  id: number;
  stage: number;
  selector: string;
  actor: number | null;
  approved: boolean | null;
  comment: string;
  decided: string | null;
  eligible: boolean;
};
export type Question = {
  type: string;
  label: string;
  options?: string[];
  scores?: number[];
  required?: boolean;
};
export type SurveyResult = {
  ticket: number;
  source: "portal" | "phone";
  answers: (string | string[] | number | null)[];
  score: string | null;
  category: string;
  agent: string | null;
  created: string;
};
export type Widget = {
  dataset: string;
  group: string;
  second?: string;
  metric: string;
  chart: string;
  wide: boolean;
  from?: string;
  to?: string;
  category?: string;
};
export type Board = {
  id?: number;
  version?: number;
  owner?: number;
  name: string;
  widgets: Widget[];
  team: number | null;
  person: number | null;
  editable: boolean;
};
export type Segment = { label: string; value: number | null; total: number };
export type ChannelSettings = {
  sms: string;
  pbx: boolean;
  messenger: boolean;
  origins: string[];
  template: string;
  widget: {
    label: string;
    side: string;
    greeting: string;
    agent: string;
    color: string;
    service: boolean;
    identified: boolean;
  };
};
export type MailboxConfig = {
  alias: string;
  category: string;
  team: number | null;
  enabled: boolean;
  problem: boolean | null;
  last_check: string | null;
};
export type CallLog = {
  id: number;
  caller: string;
  recipient: string;
  name: string | null;
  created: string;
  ticket: number | null;
  duration: number | null;
  recording: string | null;
  agent: number | null;
  direction: string;
};
export type ChatSummary = Pick<
  Ticket,
  "id" | "subject" | "agent" | "created" | "answered" | "status" | "score"
> & {
  email: string | null;
  archived: boolean;
  blocked: boolean;
  name: string;
  visitor: boolean;
};
export type VisitorSession = { ticket: number; token: string };
export type ChatHistory = {
  messages: {
    body: string;
    id: number;
    mine: boolean;
    created: string;
    filename: string | null;
  }[];
  archived: boolean;
};
export type SecurityPolicy = {
  minimum: number;
  complex: boolean;
  expiry: number;
  sessions: number;
  attempts: number;
  ips: string[];
  extensions: string[];
  mime: string[];
  retention: number;
  directory: boolean;
};
export type AuditRow = {
  event: string;
  actor: number;
  name: string;
  ip: string;
  created: string;
};
export type AccessRule = {
  person: number;
  name: string;
  role: string;
  active: boolean;
  unit: number | null;
  profile: number | null;
  personal: boolean;
  managed: boolean;
  teams: number[];
  companies: number[];
};
export type ControlPanel = {
  policy: SecurityPolicy;
  roles: (Named & { permissions: string[] })[];
  units: (Named & { manager: number; parent: number | null })[];
  hooks: (Named & {
    url: string;
    events: string[];
    enabled: boolean;
    alias: string;
  })[];
  keys: (Named & {
    last_used: string | null;
    revoked: boolean;
    scopes: string[];
  })[];
  rules: AccessRule[];
  tags: { person: number; tag: number }[];
};
export type Issue = { id: number; title: string; url: string | null };
export type ApiKeyResult = { token: string };
export type MenuItem = {
  role: string;
  section: number;
  label: string;
  position: number;
  hidden: boolean;
};
export type PrintSettings = { fields: number[]; attributes: string[] };
export type Extension = Named & { fields: string[]; writable: boolean };
export type CustomRecord = {
  id: number;
  module: number;
  ticket: number | null;
  company: number | null;
  content: Record<string, string>;
};
export type AgendaEntry = {
  ticket: number;
  title: string;
  kind: string;
  person: number | null;
  due: string;
};
export type Agenda = {
  events: AgendaEntry[];
  shifts: (Shift & { team: string })[];
  teams: Named[];
};
