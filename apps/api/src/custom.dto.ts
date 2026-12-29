import { id, title } from "./core";
import { z } from "zod";
export const roles = z
  .array(z.string().regex(/^(customer|admin|agent|profile:[1-9][0-9]*)$/))
  .max(100);
export const defineInput = z.object({
  name: title,
  fields: z
    .array(title)
    .min(1)
    .max(30)
    .refine((a) => a.length === new Set(a).size),
  readers: roles,
  writers: roles,
});
export const addInput = z.object({
  content: z.record(z.string(), z.string().max(4000)),
  ticket: id.nullable(),
  company: id.nullable(),
});
export const n = z.coerce.number().int().positive().optional();
export const agendaInput = z.object({ team: n, agent: n });
