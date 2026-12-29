import { z } from "zod";
import { id, title } from "../core";
import { fields, priority } from "../tickets/tickets.dto";
export const match = z
  .object({
    priority: priority.optional(),
    status: fields.shape.status.optional(),
    channel: title.optional(),
    team: id.optional(),
    company: id.optional(),
    tag: id.optional(),
    business: z.boolean().optional(),
    type: z.enum(["customer", "provider"]).optional(),
    field: id.optional(),
    answer: z.string().min(1).max(4000).optional(),
  })
  .strict()
  .refine((c) => !!c.field === !!c.answer);
export const actions = z
  .object({
    priority: priority.optional(),
    status: fields.shape.status.optional(),
    team: id.optional(),
    agent: id.optional(),
    strategy: z
      .enum(["fixed", "least_open", "round_robin", "skill"])
      .optional(),
    tag: id.optional(),
    watcher: id.optional(),
    notify: id.optional(),
    notifyTeam: id.optional(),
    field: id.optional(),
    answer: z.string().min(1).max(4000).optional(),
    task: title.optional(),
    person: id.optional(),
    hours: id.max(8760).optional(),
    escalate: id.optional(),
    macro: id.optional(),
    webhook: id.optional(),
    approvers: z
      .array(
        z.string().regex(/^(role:(admin|agent)|(user|team):[1-9][0-9]{0,8})$/),
      )
      .min(1)
      .max(20)
      .optional(),
    parallel: z.boolean().optional(),
    pause: z.boolean().optional(),
  })
  .strict()
  .refine(
    (a) =>
      Object.keys(a).length > 0 &&
      !!a.answer === !!a.field &&
      (!a.task || (a.hours && a.person)) &&
      (!a.strategy || (a.strategy === "fixed" ? a.agent : a.team)),
  );
export const rule = z.object({
  name: title,
  event: z.enum([
    "created",
    "updated",
    "reply",
    "status",
    "assigned",
    "breach",
    "approval",
    "survey",
    "chat",
  ]),
  position: z.number().int().min(0).max(10000),
  enabled: z.boolean(),
  stop: z.boolean(),
  category: title.nullable(),
  conditions: match,
  actions,
});
export const skillsInput = z.object({
  person: id,
  category: title,
  enabled: z.boolean(),
});
