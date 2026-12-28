import { z } from "zod";
import { title, id } from "../core";
export const survey = z.object({
  title,
  questions: z
    .array(
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("text"), label: title }),
        z.object({ type: z.literal("rating"), label: title }),
        z.object({
          type: z.literal("choice"),
          label: title,
          options: z.array(title).min(2).max(10),
        }),
      ]),
    )
    .min(1)
    .max(20),
});
export type Survey = z.infer<typeof survey> & { id: number };
export const response = z.object({
  ticket: id,
  answers: z
    .array(z.union([z.string().trim().min(1).max(1000), id.max(5)]))
    .max(20),
});
