import { id, title } from "../core";
import { z } from "zod";
export const phone = z.string().regex(/^\+[1-9]\d{6,14}$/);
export const config = z.object({
  sms: z.enum(["twilio", "kavenegar"]),
  pbx: z.boolean(),
  messenger: z.boolean(),
  origins: z
    .array(
      z.url().refine((v) => {
        const u = new URL(v);
        return (
          u.origin === v &&
          (u.protocol === "https:" ||
            ["localhost", "127.0.0.1"].includes(u.hostname))
        );
      }),
    )
    .max(50),
  template: z.string().max(4000).includes("{{message}}"),
  widget: z.object({
    label: title,
    side: z.enum(["left", "right"]),
    greeting: title,
    agent: title,
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    service: z.boolean(),
    identified: z.boolean(),
  }),
});
export const mailbox = z.object({
  alias: z.string().regex(/^[A-Z][A-Z0-9_]{0,40}$/),
  category: title,
  team: id.nullable(),
  enabled: z.boolean(),
});
export const pbx = z.object({
  id: title,
  from: phone,
  to: phone,
  duration: z.number().int().nonnegative().optional(),
  recording: z.url({ protocol: /^https$/ }).optional(),
  agent: id.optional(),
  direction: z.enum(["inbound", "outbound"]).default("inbound"),
  ticket: id.optional(),
});

export const phoneInput = z.object({ person: id, phone });
export const dialInput = z.object({ person: id, ticket: id.optional() });
