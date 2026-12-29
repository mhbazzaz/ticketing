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
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to);
export type Filter = z.infer<typeof filter>;
