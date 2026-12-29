import { z } from "zod";
import { id, title } from "./core";
export const item = z.object({ name: title });
export const tag = item.extend({ color: z.string().regex(/^#[0-9a-f]{6}$/i) });
export const time = z.iso.time({ precision: -1 });
export const shift = item.extend({
  zone: title.default("Asia/Tehran"),
  week: z
    .record(
      z.string().regex(/^[0-6]$/),
      z.tuple([time, time]).refine(([a, b]) => a < b),
    )
    .refine((w) =>
      Object.values(w).some(
        ([a, b]) =>
          Date.parse("2000-01-01T" + b + "Z") -
            Date.parse("2000-01-01T" + a + "Z") >=
          3600000,
      ),
    ),
});
export const field = item
  .extend({
    category: title,
    kind: z.enum([
      "text",
      "textarea",
      "select",
      "number",
      "multi",
      "checkbox",
      "file",
      "date",
    ]),
    preset: z.string().max(4000).default(""),
    viewers: z.array(title).max(100).default([]),
    editors: z.array(title).max(100).default([]),
    share: z.array(title).max(80).default([]),
    logic: z
      .object({
        field: id,
        value: z.string().max(4000),
        action: z.enum(["hide", "show", "require"]),
      })
      .optional(),
    hint: z.string().trim().max(300).default(""),
    options: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
    required: z.boolean().default(false),
    staff_only: z.boolean().default(false),
  })
  .refine(
    (f) =>
      (!["select", "multi"].includes(f.kind) || f.options.length > 0) &&
      (!f.logic || !f.share.length),
  );
export const team = item.extend({
  lead: id.nullable(),
  members: z.array(id).max(500),
  shift: id.nullable(),
});
export const route = z.object({
  category: title,
  team: id.nullable(),
  shift: id.nullable(),
});
