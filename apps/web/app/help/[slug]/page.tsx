import { notFound } from "next/navigation";
import { HelpChrome } from "../../help-chrome";
import { RichText } from "../../rich-text";
import { published } from "../library";
type Params = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Params) {
  const [a] = await published(await params);
  return a
    ? {
        title: a.meta_title || a.title,
        description: a.description || a.body.slice(0, 150),
      }
    : { robots: { index: false } };
}
export default async function Guide({ params }: Params) {
  const [a] = await published(await params);
  if (!a) notFound();
  return (
    <HelpChrome>
      <main className="help-body stack">
        <a href="/help">مرکز راهنما</a>
        <article
          className="public-guide"
          style={{ borderTop: "4px solid " + a.color }}
        >
          <small>
            {a.portal_name} · {a.category}
          </small>
          <h1>{a.title}</h1>
          <RichText article={a} isPublic />
        </article>
      </main>
    </HelpChrome>
  );
}
