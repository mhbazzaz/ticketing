import Markdown from "react-markdown";
import gfm from "remark-gfm";
import type { Article } from "@desk/contracts";

export function RichText({
  article: a,
  isPublic = false,
}: {
  article: Article;
  isPublic?: boolean;
}) {
  return (
    <div dir="auto" className="rich-text">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          img: () => null,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a href={href} rel="noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {a.body}
      </Markdown>
      {a.image && (
        <img
          alt={a.title}
          loading="lazy"
          src={
            isPublic
              ? "/api/help/image/" + a.id
              : "/api/knowledge/" + a.id + "/image"
          }
        />
      )}
      {a.video && <video controls preload="none" src={a.video} />}
    </div>
  );
}
