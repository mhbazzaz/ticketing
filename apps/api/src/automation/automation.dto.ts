import { z } from "zod";
import { id, title } from "../core";
export const flow = z.object({
  category: title,
  priority: z.enum(["low", "normal", "high", "urgent"]).nullable(),
  channel: z
    .enum(["chat", "portal", "email", "phone", "sms", "whatsapp"])
    .nullable(),
  agent: id.nullable(),
  escalate: id.nullable(),
  approval: z.boolean(),
});
export const day = z.iso.date();
export const decision = z.object({
  approve: z.boolean(),
  comment: z.string().trim().max(1000).default(""),
});
