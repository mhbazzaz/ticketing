import { z } from "zod";
import { User, id, title, body } from "../core";
export const publish = (u: User) =>
  u.role === "admin" ||
  (u.role === "agent" &&
    u.permissions?.some((k) => k === "publish" || k === "kb_publish"));
export const edit = (u: User) =>
  publish(u) || (u.role === "agent" && u.permissions?.includes("kb_edit"));
export const image = z.object({
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  data: z.base64().max(2796204),
});
export const draft = z
  .object({
    id: id.optional(),
    title,
    category: title,
    body: body.transform((s) => s.replace(/<\/?[a-z][^>]*>/gi, "")),
    state: z
      .enum(["draft", "review", "published", "archived"])
      .default("published"),
    visibility: z
      .enum(["public", "customers", "staff", "company", "team"])
      .default("customers"),
    tags: z.array(title).max(25).default([]),
    portal: id.default(1),
    section: id.nullish(),
    company: id.nullish(),
    team: id.nullish(),
    collection: id.nullish(),
    slug: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,119}$/)
      .optional(),
    description: z.string().max(300).optional(),
    meta_title: title.optional(),
    video: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
    image: image.optional(),
  })
  .refine(
    (a) =>
      a.body.trim() &&
      (a.visibility !== "team" || a.team) &&
      (a.visibility !== "company" || a.company),
  );

export const suggestion = z.object({
  category: title,
  q: z.string().max(1000).default(""),
});
export const saveCatalogInput = z.object({
  name: title,
  kind: z.enum(["portal", "section", "collection"]),
  portal: id.default(1),
  parent: id.nullish(),
  position: z.number().int().min(0).max(9999).default(0),
  company: id.nullish(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default("#1c4e7a"),
});
export const decideInput = z.object({ approve: z.boolean(), comment: title });
export const eventInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("rating"),
    helpful: z.boolean(),
    comment: z.string().max(500).optional(),
  }),
  z.object({ kind: z.enum(["seen", "solved"]) }),
  z.object({ kind: z.literal("link"), ticket: id }),
]);
