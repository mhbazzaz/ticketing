export type User = {
  id: number;
  name: string;
  role: "admin" | "agent" | "customer";
  email: string;
};
export type Ticket = {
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
};
export type Service = { category: string; description: string; field: string };
