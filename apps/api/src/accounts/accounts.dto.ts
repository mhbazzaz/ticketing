import { z } from "zod";
import { title } from "../core";
export const email = z.email().max(254).toLowerCase();
export const password = z
  .string()
  .min(10)
  .refine((p) => Buffer.byteLength(p) <= 72);
export const credentials = z.object({
  email,
  password,
  code: z.string().optional(),
});
export const register = credentials.extend({ name: title });
export const otp = z.object({ code: z.string().regex(/^\d{6}$/) });
export const reset = z.object({ token: z.string().length(64), password });
export const directory = z.object({
  page: z.coerce.number().int().min(1).max(10000),
  size: z.coerce.number().int().min(1).max(50).default(8),
  q: z.string().trim().max(180).optional(),
  role: z.enum(["customer", "agent", "admin"]).optional(),
  scope: z.string().optional(),
});
export const access = z.object({
  permissions: z
    .array(
      z.enum([
        "tickets",
        "assign",
        "publish",
        "reports",
        "approve",
        "surveys",
        "macros",
        "kb_edit",
        "kb_publish",
        "chat",
        "automation",
        "settings",
        "audit",
        "api_keys",
        "companies",
        "contracts",
        "modules",
      ]),
    )
    .max(17),
});
