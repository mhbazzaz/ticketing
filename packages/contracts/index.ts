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
  kind: "text" | "number" | "select" | "textarea";
  required: boolean;
  staff_only: boolean;
  hint: string;
  options: string[];
};
export type Organization = {
  companies: Named[];
  teams: Team[];
  shifts: Shift[];
  routes: ServiceRoute[];
  customers: (Named & { company: number })[];
};
export type FieldAnswer = { name: string; answer: string };
