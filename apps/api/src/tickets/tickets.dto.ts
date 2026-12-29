import { z } from "zod";
import { body, title, id } from "../core";
export const priority = z.enum(["low", "normal", "high", "urgent"]);
export const fields = z.object({
  status: z.enum(["open", "working", "waiting", "resolved", "closed"]),
  priority,
  agent: id.nullable(),
  category: title,
});
export const patch = fields
  .partial()
  .extend({ version: id.optional(), tags: z.array(id).max(50).optional() })
  .strict();
export const message = z.object({
  body,
  mentions: z.array(id).max(25).optional(),
  internal: z.boolean().default(false),
  file: z.object({ name: title, data: z.base64().max(2800000) }).optional(),
});
export const create = message.omit({ internal: true, mentions: true }).extend({
  kind: z.enum(["complaint", "purchase"]).optional(),
  subject: title,
  category: title,
  priority,
  answer: title.optional(),
  uploads: z
    .record(z.string().regex(/^[1-9][0-9]*$/), message.shape.file.unwrap())
    .optional(),
  answers: z
    .record(z.string().regex(/^[1-9][0-9]*$/), z.string().max(4000))
    .optional(),
  owner: id.optional(),
  channel: z.enum(["portal", "chat", "phone", "email"]).default("portal"),
});

export const score = z.object({ score: id.max(5) });
export type Message = z.infer<typeof message>;
export type Create = z.infer<typeof create>;
const pageSize = z.coerce.number().int().min(1).max(100);
const num = z.coerce.number().int().min(1).max(2147483647).optional();
export const queue = z.object({
  category: title.optional(),
  channel: title.optional(),
  team: num,
  company: num,
  agent: num,
  field: num,
  value: z.string().max(4000).optional(),
  approval: z.enum(["none", "pending", "approved", "rejected"]).optional(),
  sla: z.enum(["soon", "overdue", "ok"]).optional(),
  attachment: z.literal("yes").optional(),
  waiting: z.literal("yes").optional(),
  unassigned: z.literal("yes").optional(),
  createdFrom: z.iso.date().optional(),
  createdTo: z.iso.date().optional(),
  updatedFrom: z.iso.date().optional(),
  updatedTo: z.iso.date().optional(),
  resolvedFrom: z.iso.date().optional(),
  resolvedTo: z.iso.date().optional(),
  sort: z.enum(["recent", "oldest"]).default("recent"),
  take: pageSize.default(50),
  tag: z.coerce.number().int().positive().max(2147483647).optional(),
  cursor: z.string().max(64).optional(),
  q: z.string().trim().max(180).default(""),
  status: fields.shape.status.optional(),
  priority: priority.optional(),
  view: z
    .enum(["all", "mine", "unassigned", "overdue", "active", "finished"])
    .default("all"),
});
export const historyPage = z.object({
  take: pageSize.optional(),
  before: z.coerce.number().int().positive().max(2147483647).optional(),
});
export type HistoryPage = z.infer<typeof historyPage>;
export const cursor = z.object({
  time: z.iso.datetime(),
  id: z.coerce.number().int().positive().max(2147483647),
});
export type Queue = z.infer<typeof queue>;
