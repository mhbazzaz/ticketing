import { z } from "zod";
import { title, id, body } from "../core";
import { queue } from "./tickets.dto";
export const macro = z.object({
  id: id.optional(),
  title,
  body,
  category: title.nullable(),
  tags: z.array(z.string().trim().min(1).max(64)).max(25),
  active: z.boolean(),
});
export const view = z.object({
  id: id.optional(),
  name: title,
  filters: queue.omit({ cursor: true, take: true }),
  columns: z
    .array(z.enum(["customer", "priority", "status", "number", "time"]))
    .max(5),
  pinned: z.boolean(),
  team: id.nullable(),
});
export const task = z
  .object({
    kind: z.enum(["task", "call", "meeting"]),
    invites: z.array(id).max(25).default([]),
    title,
    person: id,
    due: z.iso.datetime(),
    reminder: z.iso.datetime().nullable(),
  })
  .refine((t) => !t.reminder || Date.parse(t.reminder) <= Date.parse(t.due));
export const hours = id.max(8760).nullable();

export const followInput = z.object({ person: id, watch: z.boolean() });
export const savePreferencesInput = z.object({
  mail: z.boolean(),
  inbox: z.boolean(),
  sms: z.boolean().default(false),
});
export const policyInput = z.object({ resolved: hours, waiting: hours });
