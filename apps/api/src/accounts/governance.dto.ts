import { z } from "zod";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { id, title } from "../core";
export const resources = [
  "tickets",
  "messages",
  "customers",
  "companies",
  "articles",
  "reports",
] as const;
export const scopes = z.enum(resources);
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const strings = z.array(z.string().trim().min(1).max(120)).max(150);
export const whole = z.number().int().min(0);
export const policy = z.object({
  minimum: whole.min(10).max(64),
  complex: z.boolean(),
  expiry: whole.max(3650),
  sessions: whole.max(100),
  attempts: whole.min(3).max(100),
  ips: strings.refine((list) => list.every((v) => isIP(v))),
  extensions: strings,
  mime: strings,
  retention: whole.min(1).max(3650),
  directory: z.boolean(),
});
export const list = z.array(id).max(200);
export const rule = z.object({
  person: id,
  teams: list,
  companies: list,
  personal: z.boolean(),
  managed: z.boolean(),
  profile: id.nullable(),
  active: z.boolean(),
  unit: id.nullable(),
});
export const url = z.url({ protocol: /^https$/ }).max(1000);
export const endpoint = z.object({
  name: title,
  url,
  alias: z.string().regex(/^[A-Z][A-Z0-9_]{0,40}$/),
  enabled: z.boolean(),
  events: z
    .array(z.enum(["created", "updated", "reply", "breach", "survey"]))
    .max(5),
});

export const eventsInput = z.object({
  actor: z.coerce.number().int().positive().optional(),
  event: z.string().max(120).optional(),
  day: z.iso.date().optional(),
});
export const issueInput = z.object({ ticket: id, title, url: url.optional() });
