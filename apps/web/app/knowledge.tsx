import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type {
  Catalog,
  Named,
  Article,
  ArticleStats,
  User,
} from "@desk/contracts";
import { BookOpen, Search } from "lucide-react";
import { api, fa, Run, values } from "./common";
import { RichText } from "./rich-text";
import { Modal } from "./modal";
function options(rows: Named[] = []) {
  return rows.map((r) => (
    <option key={r.id} value={r.id}>
      {r.name}
    </option>
  ));
}
const states = {
  published: "منتشرشده",
  review: "در انتظار تأیید",
  draft: "پیش‌نویس",
  archived: "بایگانی",
};
const audiences = {
  customers: "مشتریان",
  staff: "کارکنان",
  public: "عمومی",
  company: "شرکت",
  team: "تیم",
};
export const canPublish = (u: User) =>
  u.role === "admin" ||
  (u.role === "agent" &&
    u.permissions?.some((k) => k === "publish" || k === "kb_publish"));
export const canEdit = (u: User) =>
  canPublish(u) || (u.role === "agent" && u.permissions?.includes("kb_edit"));
export async function articleData(form: HTMLFormElement) {
  const d = values(form),
    file = new FormData(form).get("picture") as File;
  let image;
  if (file?.size) {
    if (file.size > 2097152) throw Error("حداکثر حجم تصویر ۲ مگابایت است");
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    image = { mime: file.type, data };
  }
  return {
    id: Number(d.id) || undefined,
    title: d.title,
    category: d.category,
    body: d.body,
    state: d.state,
    visibility: d.visibility,
    portal: Number(d.portal) || 1,
    section: Number(d.section) || null,
    collection: Number(d.collection) || null,
    team: d.visibility === "team" ? Number(d.team) : null,
    company: d.visibility === "company" ? Number(d.company) : null,
    slug: d.slug || undefined,
    description: d.description,
    meta_title: d.meta_title || undefined,
    video: d.video || undefined,
    image,
    tags: d.tags
      .split(/[,،]/)
      .map((t) => t.trim())
      .filter(Boolean),
  };
}
export function ArticleForm({
  article: a,
  me,
}: {
  article?: Article;
  me: User;
}) {
  const { data } = useSWR<Catalog>("knowledge/catalog", api);
  const [portal, set] = useState(a?.portal || 1),
    [audience, choose] = useState(a?.visibility || "customers");
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, show] = useState(false),
    [content, update] = useState(a?.body || "");
  function insert(prefix: string, suffix: string) {
    const el = ref.current!;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const selection = el.value.slice(start, end);
    el.setRangeText(prefix + selection + suffix, start, end, "end");
    update(el.value);
    el.focus();
    el.setSelectionRange(
      start + prefix.length,
      start + prefix.length + selection.length,
    );
  }
  return (
    <>
      <input type="hidden" name="id" value={a?.id || ""} />
      <label>
        عنوان
        <input name="title" defaultValue={a?.title} minLength={2} required />
      </label>
      <div className="editor-actions">
        {[
          ["عنوان", "## ", ""],
          ["پررنگ", "**", "**"],
          ["مورب", "*", "*"],
          ["فهرست", "\n- ", ""],
          ["پیوند", "[", "](https://)"],
          ["کد", "`", "`"],
          ["جدول", "\n| ستون اول | ستون دوم |\n|---|---|\n| ", " |  |\n"],
        ].map(([label, p, s]) => (
          <button type="button" key={label} onClick={() => insert(p, s)}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => show(!preview)}>
          پیش‌نمایش
        </button>
      </div>
      <label>
        متن
        <textarea
          name="body"
          ref={ref}
          required
          rows={6}
          maxLength={12000}
          value={content}
          onChange={(e) => update(e.target.value)}
        />
      </label>
      {preview && <RichText article={{ body: content } as Article} />}
      <fieldset>
        <legend>مرحله</legend>
        {Object.entries(states)
          .filter(([k]) => canPublish(me) || ["draft", "review"].includes(k))
          .map(([k, v]) => (
            <label key={k} className="check">
              <input
                type="radio"
                name="state"
                value={k}
                defaultChecked={
                  k === (a?.state || (canPublish(me) ? "published" : "draft"))
                }
              />
              {v}
            </label>
          ))}
      </fieldset>
      <fieldset>
        <legend>دسترسی</legend>
        {Object.entries(audiences).map(([k, v]) => (
          <label key={k} className="check">
            <input
              type="radio"
              name="visibility"
              value={k}
              checked={audience === k}
              onChange={() => choose(k)}
            />
            {v}
          </label>
        ))}
      </fieldset>
      {audience === "team" && (
        <label>
          تیم
          <select name="team" required defaultValue={a?.team}>
            {options(data?.teams)}
          </select>
        </label>
      )}
      {audience === "company" && (
        <label>
          شرکت
          <select name="company" required defaultValue={a?.company}>
            {options(data?.companies)}
          </select>
        </label>
      )}
      <label>
        برچسب‌ها با ویرگول
        <input name="tags" defaultValue={a?.tags.join("، ")} />
      </label>
      <details>
        <summary>پرتال، مجموعه و رسانه</summary>
        <div className="stack">
          <label>
            پرتال
            <input type="hidden" name="portal" value={portal} />
          </label>
          {data?.portals.map((p) => (
            <label className="check" key={p.id}>
              <input
                type="radio"
                checked={portal === p.id}
                onChange={() => set(p.id)}
              />
              {p.name}
            </label>
          ))}
          {[
            [
              "section",
              "بخش",
              data?.sections.filter((s) => s.portal === portal),
            ],
            ["collection", "مجموعه", data?.collections],
          ].map(([key, title, rows]) => (
            <fieldset key={String(key)}>
              <legend>{String(title)}</legend>
              <label className="check">
                <input
                  type="radio"
                  name={String(key)}
                  value=""
                  defaultChecked={!a?.[key as "section" | "collection"]}
                />
                بدون گروه
              </label>
              {((rows as Named[]) || []).map((r) => (
                <label className="check" key={r.id}>
                  <input
                    type="radio"
                    name={String(key)}
                    value={r.id}
                    defaultChecked={
                      r.id === a?.[key as "section" | "collection"]
                    }
                  />
                  {r.name}
                </label>
              ))}
            </fieldset>
          ))}
          <label>
            تصویر
            <input
              name="picture"
              type="file"
              accept="image/png,image/webp,image/jpeg"
            />
          </label>
          <label>
            نشانی ویدئو
            <input
              name="video"
              type="url"
              dir="ltr"
              defaultValue={a?.video || ""}
            />
          </label>
          <label>
            نشانی کوتاه انگلیسی
            <input
              name="slug"
              pattern="[a-z0-9][a-z0-9\\-]*"
              dir="ltr"
              defaultValue={a?.slug}
            />
          </label>
          <label>
            عنوان جستجو
            <input name="meta_title" defaultValue={a?.meta_title || ""} />
          </label>
          <label>
            توضیحات جستجو
            <input name="description" defaultValue={a?.description || ""} />
          </label>
        </div>
      </details>
    </>
  );
}

export function ArticleActions({
  a,
  me,
  run,
  edit,
}: {
  a: Article;
  me: User;
  run: Run;
  edit: () => void;
}) {
  const { mutate } = useSWRConfig();
  const [saved, mark] = useState(false);
  return (
    <>
      <RichText article={a} />
      {a.review && <small>نظر بازبین · {a.review}</small>}
      {a.state && (
        <small>
          {states[a.state]} ·{" "}
          {audiences[a.visibility as keyof typeof audiences]}
        </small>
      )}
      {a.visibility === "public" && a.state === "published" && (
        <a href={"/help/" + a.slug}>پیوند عمومی</a>
      )}
      {canEdit(me) && (canPublish(me) || a.state === "draft") && (
        <button onClick={edit}>ویرایش مقاله</button>
      )}
      {a.state === "review" && canPublish(me) && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const comment = values(e.currentTarget).comment,
              approve =
                (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                  "value",
                ) === "yes";
            run(async () => {
              await api("knowledge/" + a.id + "/decision", {
                comment,
                approve,
              });
              await mutate("articles?manage=1");
              await mutate("articles");
            });
          }}
        >
          <label>
            نظر بازبین
            <input name="comment" required minLength={2} />
          </label>
          <button value="yes">تأیید</button>
          <button value="no">رد</button>
        </form>
      )}
      {(!a.state || a.state === "published") &&
        (saved ? (
          <small>نظر شما ثبت شد</small>
        ) : (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const comment = values(e.currentTarget).comment,
                helpful =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) === "yes";
              run(async () => {
                await api("knowledge/" + a.id + "/event", {
                  kind: "rating",
                  comment,
                  helpful,
                });
                mark(true);
              });
            }}
          >
            <label>
              نظر اختیاری
              <input name="comment" maxLength={500} />
            </label>
            <button value="yes">مفید بود</button>
            <button value="no">مفید نبود</button>
          </form>
        ))}
    </>
  );
}
export function Suggestions({
  category,
  query,
  close,
  run,
}: {
  category: string;
  query: string;
  close: () => void;
  run: Run;
}) {
  const [term, set] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => set(query.slice(0, 800)), 400);
    return () => clearTimeout(timer);
  }, [query]);
  const seen = useRef(new Set<number>());
  const { data = [] } = useSWR<Article[]>(
    category ? ["knowledge/suggest",category,term] : null,
    ()=>api<Article[]>("knowledge/suggest",{category,q:term}),
  );
  useEffect(() => {
    for (const a of data)
      if (!seen.current.has(a.id)) {
        seen.current.add(a.id);
        void api("knowledge/" + a.id + "/event", { kind: "seen" }).catch(() =>
          seen.current.delete(a.id),
        );
      }
  }, [data]);
  return (
    <>
      {data.map((a) => (
        <details key={a.id}>
          <summary>
            <BookOpen />
            راهنما · {a.title}
          </summary>
          <RichText article={a} />
          <button
            type="button"
            onClick={() =>
              run(async () => {
                await api("knowledge/" + a.id + "/event", { kind: "solved" });
                close();
              })
            }
          >
            مشکلم حل شد، بستن فرم
          </button>
        </details>
      ))}
    </>
  );
}
export function SearchKnowledge({
  articles,
  id,
  category,
  run,
  insert,
}: {
  articles: Article[];
  id: number;
  category: string;
  run: Run;
  insert: (s: string) => void;
}) {
  const [open, show] = useState(false),
    [q, set] = useState("");
  const { data: links = [], mutate } = useSWR<number[]>(
    "knowledge/links/" + id,
    api,
  );
  const found = articles
    .filter((a) =>
      [a.title, a.body, a.category, ...a.tags]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.category === category) - Number(a.category === category),
    );
  return (
    <>
      <button
        type="button"
        className="upload"
        aria-label="درج از دانشنامه"
        onClick={() => show(true)}
      >
        <BookOpen />
        دانشنامه
      </button>
      {open && (
        <Modal title="مقاله‌های مرتبط" close={() => show(false)}>
          <div className="modal-body stack">
            <input
              aria-label="جستجوی دانشنامه"
              placeholder="جستجو در متن، عنوان و برچسب‌ها"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
            {!found.length && <p>مقاله‌ای پیدا نشد.</p>}
            {found.map((a) => (
              <div key={a.id}>
                <details>
                  <summary>{a.title}</summary>
                  <RichText article={a} />
                </details>
                <div className="line">
                  <button
                    type="button"
                    onClick={() => {
                      insert(a.body);
                      show(false);
                    }}
                  >
                    درج متن
                  </button>
                  {links.includes(a.id) ? (
                    <small>پیوند داده شد</small>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        run(async () => {
                          await api("knowledge/" + a.id + "/event", {
                            kind: "link",
                            ticket: id,
                          });
                          await mutate();
                        })
                      }
                    >
                      پیوند به تیکت
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
export function KnowledgeReport() {
  const { data = [] } = useSWR<ArticleStats[]>("knowledge/metrics", api);
  return (
    <section className="breakdown">
      <h2>اثر دانشنامه</h2>
      <div className="table">
        <table aria-label="اثر دانشنامه">
          <thead>
            <tr>
              {[
                "مقاله",
                "نمایش پیشنهاد",
                "حل بدون تیکت",
                "مفید",
                "غیرمفید",
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id}>
                <td>{r.title}</td>
                <td>{fa(r.seen)}</td>
                <td>{fa(r.solved)}</td>
                <td>{fa(r.positive)}</td>
                <td>{fa(r.negative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function CatalogTools({
  admin,
  run,
  portal,
  setPortal,
  section,
  setSection,
}: {
  admin: boolean;
  run: Run;
  portal: number;
  section: number;
  setPortal: (v: number) => void;
  setSection: (v: number) => void;
}) {
  const { data, mutate } = useSWR<Catalog>("knowledge/catalog", api);
  const [kind, choose] = useState("section");
  if (!data) return null;
  const sections = data.sections.filter((s) => !portal || portal === s.portal);
  function nested(parent: number | null, depth = 0): Named[] {
    return sections
      .filter((s) => s.parent === parent)
      .flatMap((s) => [
        { ...s, name: "ـ ".repeat(depth) + s.name },
        ...nested(s.id, depth + 1),
      ]);
  }
  return (
    <>
      <div
        className="row catalog-bar"
        style={{
          borderInlineStart:
            "4px solid " +
            (data.portals.find((p) => p.id === portal)?.color ||
              "var(--brand)"),
        }}
      >
        <label>
          پرتال
          <select
            value={portal}
            onChange={(e) => {
              setPortal(+e.target.value);
              setSection(0);
            }}
          >
            <option value="0">همه پرتال‌ها</option>
            {options(data.portals)}
          </select>
        </label>
        <label>
          بخش
          <select value={section} onChange={(e) => setSection(+e.target.value)}>
            <option value="0">همه بخش‌ها</option>
            {options(nested(null))}
          </select>
        </label>
        <a href="/help">راهنمای عمومی</a>
      </div>
      {admin && (
        <details>
          <summary>مدیریت پرتال، بخش و مجموعه</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const el = e.currentTarget,
                d = values(el);
              run(async () => {
                await api("knowledge/catalog", {
                  kind,
                  name: d.name,
                  parent: Number(d.parent) || null,
                  portal: portal || 1,
                  company: Number(d.company) || null,
                  color: d.color,
                  position: Number(d.position) || 0,
                });
                await mutate();
                el.reset();
              });
            }}
          >
            <div className="row">
              <label>
                نوع
                <select value={kind} onChange={(e) => choose(e.target.value)}>
                  <option value="section">بخش</option>
                  <option value="portal">پرتال</option>
                  <option value="collection">مجموعه عمومی</option>
                </select>
              </label>
              <label>
                نام
                <input required name="name" minLength={2} />
              </label>
            </div>
            {kind === "section" && (
              <>
                <small>
                  پرتال مقصد ·{" "}
                  {data.portals.find((p) => p.id === (portal || 1))?.name}
                </small>
                <div className="row">
                  <label>
                    بخش بالادست
                    <select name="parent">
                      <option value="">ریشه</option>
                      {options(
                        sections.filter((s) => s.portal === (portal || 1)),
                      )}
                    </select>
                  </label>
                  <label>
                    ترتیب
                    <input
                      type="number"
                      min={0}
                      defaultValue={0}
                      name="position"
                    />
                  </label>
                </div>
              </>
            )}
            {kind === "portal" && (
              <div className="row">
                <label>
                  شرکت
                  <select name="company">
                    <option value="">همه</option>
                    {options(data.companies)}
                  </select>
                </label>
                <label>
                  رنگ
                  <input type="color" name="color" defaultValue="#1c4e7a" />
                </label>
              </div>
            )}
            <button className="primary">افزودن</button>
            {data.collections.map((c) => (
              <a key={c.id} href={"/help?collection=" + c.id}>
                {c.name}
              </a>
            ))}
          </form>
        </details>
      )}
    </>
  );
}
