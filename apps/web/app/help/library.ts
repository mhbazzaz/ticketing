import type { Article } from "@desk/contracts";
export async function published(query: Record<string, string>) {
  const url =
    (process.env.INTERNAL_API || "http://127.0.0.1:4000") +
    "/help?" +
    new URLSearchParams(query);
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw Error("دریافت راهنما ناموفق بود");
  return (await r.json()) as Article[];
}
