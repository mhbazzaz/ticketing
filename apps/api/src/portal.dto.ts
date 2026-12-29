import { z } from "zod";
import { title, id, body } from "./core";
export const asset = z
  .url({ protocol: /^https$/ })
  .max(500)
  .nullable();
export const brand = z.object({
  name: title,
  color: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .nullable(),
  icon: asset,
  logo: asset,
  greeting: title,
  sections: z
    .array(z.enum(["knowledge", "tickets", "announcements", "surveys"]))
    .max(4),
  contracts: z.boolean(),
  complaint: id.nullable(),
  purchase: title.nullable(),
});
export const windowFields = { starts: z.iso.date(), ends: z.iso.date() };
export const contract = z.object({
  ...windowFields,
  company: id,
  quota: id.nullable(),
  categories: z.array(title).nonempty().max(250),
});
export const bulletin = z.object({
  ...windowFields,
  company: id.nullable(),
  portal: id.nullable(),
  title,
  body,
});
export const resource = z.object({
  title,
  company: id.nullable(),
  filename: title,
  data: z.base64().max(2796204),
});
