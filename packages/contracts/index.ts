export type User = {
  id: number;
  name: string;
  role: "admin" | "agent" | "customer";
  email: string;
  permissions?: string[];
  mfa_enabled?: boolean;
};
export type Ticket = {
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
