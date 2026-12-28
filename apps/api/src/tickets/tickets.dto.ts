import { z } from "zod";
import { body, title, id } from "../core";
export const priority = z.enum(["low", "normal", "high", "urgent"]);
export const fields = z.object({
  status: z.enum(["open", "working", "waiting", "resolved", "closed"]),
  priority,
  agent: id.nullable(),
  category: title,
});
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
  owner: id.optional(),
  channel: z.enum(["portal", "chat", "phone", "email"]).default("portal"),
});

export const score = z.object({ score: id.max(5) });
export type Message = z.infer<typeof message>;
export type Create = z.infer<typeof create>;
