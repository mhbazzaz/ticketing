import { z } from "zod";
export const filter = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    group: z
      .enum([
        "tag",
        "day",
        "agent",
        "category",
        "channel",
        "priority",
        "status",
      ])
      .default("day"),
    page: z.coerce.number().int().min(1).max(10000).optional(),
    size: z.coerce.number().int().min(1).max(50).optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to);
export type Filter = z.infer<typeof filter>;
