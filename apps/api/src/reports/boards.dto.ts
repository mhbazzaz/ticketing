import { id, title } from "../core";
import { z } from "zod";
export const keys = z.enum([
  "day",
  "agent",
  "category",
  "status",
  "priority",
  "channel",
  "age",
  "survey",
  "source",
  "direction",
  "article",
  "outcome",
]);
export const widget = z
  .object({
    dataset: z.enum(["tickets", "surveys", "calls", "knowledge"]),
    group: keys,
    second: keys.optional(),
    metric: z.enum([
      "count",
      "response",
      "resolution",
      "late",
      "csat",
      "duration",
      "points",
    ]),
    chart: z.enum(["table", "line", "bar", "kpi"]),
    wide: z.boolean(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    category: title.optional(),
  })
  .refine((w) => {
    const allowed = {
      tickets: [
        "day",
        "agent",
        "category",
        "status",
        "priority",
        "channel",
        "age",
      ],
      surveys: ["day", "agent", "category", "survey", "source"],
      calls: ["day", "agent", "category", "direction"],
      knowledge: ["day", "category", "article", "outcome"],
    }[w.dataset];
    return (
      allowed.includes(w.group) &&
      (!w.second || allowed.includes(w.second)) &&
      (!w.from || !w.to || w.from <= w.to) &&
      (w.metric === "count" ||
        {
          tickets: ["response", "resolution", "late", "csat"],
          knowledge: [],
          calls: ["duration"],
          surveys: ["points"],
        }[w.dataset].includes(w.metric as never))
    );
  });
export const board = z.object({
  id: id.optional(),
  version: id.optional(),
  name: title,
  team: id.nullable(),
  person: id.nullable(),
  editable: z.boolean(),
  widgets: z.array(widget).min(1).max(16),
});
