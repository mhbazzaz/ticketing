import { z } from "zod";
import { createHash } from "node:crypto";
import { title, body, id } from "../core";
import { message } from "../tickets/tickets.dto";

export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export const start = z.object({
  name: title.optional(),
  email: z.email().max(254).optional(),
  category: title.optional(),
  body,
  file: message.shape.file,
});
export const token = z.string().regex(/^[a-f0-9]{64}$/);
export const manageInput = z.object({
  ticket: id,
  action: z.enum(["archive", "block", "team", "resume", "convert"]),
  team: id.optional(),
});
