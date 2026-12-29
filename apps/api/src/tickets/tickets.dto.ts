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
  internal: z.boolean().default(false),
  file: z.object({ name: title, data: z.base64().max(2800000) }).optional(),
});
export const create = message.omit({ internal: true }).extend({
  subject: title,
  category: title,
  priority,
  answer: title.optional(),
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
export const queue = z.object({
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
