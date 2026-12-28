import { z } from "zod";
import { title, id, body } from "../core";
export const article = z.object({ title, body, category: title });
export const service = z.object({
  category: title,
  description: title,
  field: z.string().trim().max(80).default(""),
});
export const rule = z.object({
  category: title,
  agent: id,
  hours: id.max(720),
  followup: id.max(720).default(8),
  resolution: id.max(8760).default(72),
  calendar: z.boolean().default(false),
});
