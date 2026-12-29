import { published } from "./library";
export default async function Help({
  searchParams,
}: {
  searchParams: Promise<{ collection?: string; q?: string }>;
}) {
  const { collection, q = "" } = await searchParams;
  const list = await published(
    collection && /^\d{1,9}$/.test(collection) ? { collection } : {},
  );
  const matches = list.filter((a) =>
    [a.title, a.body, a.category, ...a.tags]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <main className="workspace settings stack">
      <a href="/">ورود به میز پشتیبانی</a>
      <h1>مرکز راهنما</h1>
      <form className="row">
        {collection && (
          <input type="hidden" name="collection" value={collection} />
        )}
        <label>
          جستجوی راهنما
          <input name="q" defaultValue={q} />
        </label>
        <button>جستجو</button>
      </form>
      {matches.map((a) => (
        <a key={a.id} href={"/help/" + a.slug} className="public-guide">
          <small>
            {a.portal_name} · {a.category}
          </small>
          <h2>{a.title}</h2>
          <p>{a.description || a.body.slice(0, 120)}</p>
        </a>
      ))}
      {!matches.length && <p>راهنمایی پیدا نشد.</p>}
    </main>
  );
}
