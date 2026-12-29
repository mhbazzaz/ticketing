import { z } from "zod";
import { title, id } from "../core";
const question = z
  .object({
    type: z.enum(["rating", "choice", "multi", "yesno", "nps", "text"]),
    label: title,
    required: z.boolean().default(true),
    options: z
      .array(z.string().trim().min(1).max(180))
      .min(2)
      .max(10)
      .optional(),
    scores: z.array(z.number().min(-10000).max(10000)).optional(),
  })
  .refine((q) =>
    ["choice", "multi"].includes(q.type)
      ? !!q.options &&
        new Set(q.options).size === q.options.length &&
        (!q.scores || q.scores.length === q.options.length)
      : !q.options && !q.scores,
  );
export const survey = z.object({
  title,
  questions: z.array(question).min(1).max(20),
});
export type Survey = z.infer<typeof survey> & { id: number };
export const response = z.object({
  ticket: id,
  source: z.enum(["portal", "phone"]).default("portal"),
  answers: z
    .array(
      z
        .union([
          z.string().trim().min(1).max(1000),
          z.number().int().min(0).max(10),
          z.array(z.string().max(180)).min(1).max(10),
        ])
        .nullable(),
    )
    .max(20),
});
