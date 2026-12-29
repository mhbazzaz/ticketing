import { InsertMacro, Teamwork, eligible } from "./ticket-tools";
import type { IntakeField, Tag } from "@desk/contracts";
import { Modal, Confirm } from "./modal";
import { Feedback } from "./surveys";
import { useState, useEffect, useRef } from "react";
import useSWR from "swr";
import {
  ArrowRight,
  Paperclip,
  Send,
  LockKeyhole,
  MessagesSquare,
  Clock3,
  Star,
  BookOpen,
  FileText,
} from "lucide-react";
import type { User, Ticket, Entry, Article, Service } from "@desk/contracts";
import {
  api,
  Run,
  values,
  Options,
  Avatar,
  status,
  priorities,
  channels,
  overdue,
  done,
  fa,
  date,
} from "./common";
export type Props = {
  categories: string[];
  services: Service[];
  me: User;
  people: User[];
  run: Run;
  refresh: () => Promise<unknown>;
};
async function attachment(form: HTMLFormElement) {
  const file = new FormData(form).get("file") as File;
  if (!file?.size) return;
  if (file.size > 2097152) throw Error("حجم فایل باید کمتر از ۲ مگابایت باشد");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { name: file.name, data };
}
function Upload({ disabled = false }: { disabled?: boolean }) {
  const [name, set] = useState("");
  return (
    <label className="upload" title={name || "پیوست تا ۲ مگابایت"}>
      <Paperclip />
      <span>{name || "پیوست"}</span>
      <input
        aria-label="پیوست"
        disabled={disabled}
        type="file"
        name="file"
        onChange={(e) => set(e.target.files?.[0]?.name || "")}
      />
    </label>
  );
}
export function Create({
  message,
  categories,
  services,
  people,
  me,
  run,
  refresh,
  close,
  open,
}: Props & { message: string; close: () => void; open: (id: number) => void }) {
  const [category, setCategory] = useState(categories[0] || "");
  const { data: fields = [] } = useSWR<IntakeField[]>("fields", (k: string) =>
    api<IntakeField[]>(k),
  );
  const current = services.find((s) => s.category === category);
  const { data: articles = [] } = useSWR<Article[]>(
    category ? "articles?category=" + encodeURIComponent(category) : null,
    (k: string) => api<Article[]>(k),
  );
  const [saving, setSaving] = useState(false);
  return (
    <Modal title="تیکت جدید" close={close} busy={saving}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = values(form);
          run(async () => {
            setSaving(true);
            try {
              const result = await api<{ id: number }>("tickets", {
                ...data,
                answers: Object.fromEntries(
                  Object.entries(data)
                    .filter(([k]) => k.startsWith("field-"))
                    .map(([k, v]) => [k.slice(6), v]),
                ),
                owner: Number(data.owner) || undefined,
                file: await attachment(form),
              });
              await refresh();
              open(result.id);
            } finally {
              setSaving(false);
            }
          });
        }}
      >
        <div className="modal-body stack">
          {me.role !== "customer" && (
            <label>
              مشتری
              <select required name="owner">
                <option value="">انتخاب مشتری</option>
                {people
                  .filter((p) => p.role === "customer")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.email}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            موضوع
            <input
              placeholder="موضوع درخواست را کوتاه بنویسید"
              name="subject"
              required
              minLength={2}
              maxLength={180}
            />
          </label>
          <div className="field-grid">
            <label>
              دسته‌بندی
              <select
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              اولویت
              <select name="priority" defaultValue="normal">
                <Options map={priorities} />
              </select>
            </label>
            <label>
              کانال
              <select name="channel">
                <Options
                  map={
                    me.role === "customer"
                      ? { portal: "پرتال", chat: "گفتگو" }
                      : channels
                  }
                />
              </select>
            </label>
          </div>
          {current?.description && (
            <small className="hint">{current.description}</small>
          )}
          {current?.field && (
            <label>
              {current.field}
              <input name="answer" required minLength={2} maxLength={180} />
            </label>
          )}
          {fields
            .filter((f) => f.category === category)
            .map((f) => {
              const attrs = { name: "field-" + f.id, required: f.required };
              return (
                <label key={f.id}>
                  {f.name}
                  {f.required ? " *" : ""}
                  {f.staff_only ? " · داخلی" : ""}
                  {f.kind === "select" ? (
                    <select {...attrs}>
                      <option value="">انتخاب کنید</option>
                      {f.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : f.kind === "textarea" ? (
                    <textarea {...attrs} maxLength={4000} />
                  ) : (
                    <input
                      {...attrs}
                      type={f.kind}
                      step={f.kind === "number" ? "any" : undefined}
                      maxLength={4000}
                    />
                  )}
                  {f.hint && <small>{f.hint}</small>}
                </label>
              );
            })}
          {articles.map((a) => (
            <details key={a.id}>
              <summary>
                <FileText />
                راهنما · {a.title}
              </summary>
              <p>{a.body}</p>
            </details>
          ))}
          <label>
            شرح درخواست
            <textarea
              name="body"
              placeholder="جزئیات درخواست و مراحل انجام‌شده را بنویسید…"
              required
              rows={4}
              maxLength={12000}
            />
          </label>
        </div>
        {message && (
          <p className="late" role="alert">
            {message}
          </p>
        )}
        <footer>
          <Upload disabled={saving} />
          <button type="button" disabled={saving} onClick={close}>
            انصراف
          </button>
          <button className="primary" disabled={saving}>
            {saving ? "در حال ثبت…" : "ثبت تیکت"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
export const threadPath = (id: number) => "tickets/" + id + "?take=50";
type ThreadPage = { ticket: Ticket; messages: Entry[]; before: number | null };
export function Thread({
  categories,
  id,
  me,
  people,
  run,
  refresh,
  back,
  drafts,
  saveDraft,
}: Props & {
  drafts: Map<string, string>;
  saveDraft: (key: string, value: string, submitted?: string) => void;
  id: number;
  back: () => void;
}) {
  const { data: tags = [] } = useSWR<Tag[]>(
    me.role !== "customer" ? "tags" : null,
    (k: string) => api<Tag[]>(k),
  );
  const { data: viewers = [] } = useSWR<{ id: number; name: string }[]>(
    me.role === "customer" ? null : "viewing/" + id,
    api,
    { refreshInterval: 25000 },
  );
  useEffect(() => {
    if (me.role === "customer") return;
    const ping = () => {
      if (!document.hidden && area.current?.offsetWidth)
        void api("viewing/" + id, {}).catch(() => {});
    };
    const timer = setInterval(ping, 20000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [me.role, id]);
  const [queued, setQueued] = useState(false);
  const path = "tickets/" + id;
  const { data, mutate, error } = useSWR<ThreadPage>(
    threadPath(id),
    (k) => api(k),
    { refreshInterval: 45000 },
  );
  const [history, setHistory] = useState<number[]>([]);
  const cursor = history.at(-1);
  const older = useSWR<ThreadPage>(
    cursor ? threadPath(id) + "&before=" + cursor : null,
    (k: string) => api<ThreadPage>(k),
  );
  const visible = cursor ? older.data : data;
  const [note, setNote] = useState(false),
    [sending, setSending] = useState(false),
    [version, setVersion] = useState(0);
  const [mentions, mention] = useState<Record<string, number[]>>({});
  const draftKey = id + (note ? "-private" : "-public");
  const text = drafts.get(draftKey) || "";
  function setText(value: string) {
    saveDraft(draftKey, value);
  }
  const { data: articles = [] } = useSWR<Article[]>(
    me.role !== "customer" ? "articles" : null,
    (k: string) => api<Article[]>(k),
  );
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = area.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visible?.messages.at(-1)?.id, cursor]);
  useEffect(() => {
    if (!data || me.role === "customer" || !area.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !document.hidden)
        void api("viewing/" + id, {}).catch(() => {});
    });
    observer.observe(area.current);
    return () => observer.disconnect();
  }, [id, me.role, !!data]);
  if (!data) return <p>{error ? "خطا در دریافت تیکت" : "در حال دریافت…"}</p>;
  const { ticket: t } = data;
  const agent = me.role !== "customer";
  function change(delta: object) {
    run(async () => {
      try {
        await api(path, { ...delta, version: t.version }, "PATCH");
      } catch (e) {
        await mutate();
        throw e;
      }
      await Promise.all([mutate(), refresh()]);
    });
  }
  return (
    <section className={t.channel === "chat" ? "thread chat" : "thread"}>
      <header>
        <div className="line">
          <button className="back" aria-label="بازگشت" onClick={back}>
            <ArrowRight />
          </button>
          <b>
            تیکت <bdi dir="ltr">#{fa(id)}</bdi>
          </b>
          <span>·</span>
          {t.category} ·{" "}
          {channels[t.channel] ||
            ({ sms: "پیامک", whatsapp: "واتس‌اپ" } as Record<string, string>)[
              t.channel
            ]}
          <span className={"badge " + t.status}>{status[t.status]}</span>
          {agent && <Teamwork {...{ id, me, people, run }} />}
        </div>
        {viewers.length > 0 && (
          <small>در حال مشاهده · {viewers.map((v) => v.name).join("، ")}</small>
        )}
        <h2>
          <bdi>{t.subject}</bdi>
        </h2>
        {agent && (
          <div className="line controls">
            <label>
              وضعیت
              <select
                aria-label="وضعیت"
                value={t.status}
                onChange={(e) => change({ status: e.target.value })}
              >
                <Options map={status} />
              </select>
            </label>
            <label>
              اولویت
              <select
                aria-label="اولویت"
                value={t.priority}
                onChange={(e) => change({ priority: e.target.value })}
              >
                <Options map={priorities} />
              </select>
            </label>
            <label>
              کارشناس
              <select
                aria-label="کارشناس"
                disabled={
                  me.role === "agent" && !me.permissions?.includes("assign")
                }
                value={t.agent || ""}
                onChange={(e) =>
                  change({ agent: Number(e.target.value) || null })
                }
              >
                <option value="">بدون مسئول</option>
                {people
                  .filter((p) => p.role !== "customer")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              دسته‌بندی
              <select
                aria-label="دسته‌بندی"
                value={t.category}
                onChange={(e) => change({ category: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {["pending", "rejected"].includes(t.approval) && (
          <div className="line">
            <small>
              {t.approval === "pending" ? "در انتظار تأیید" : "رد شده"}
            </small>
            {t.approval === "pending" &&
              (me.role === "admin" ||
                (agent && me.permissions?.includes("approve"))) &&
              [true, false].map((approve) => (
                <button
                  key={String(approve)}
                  onClick={() =>
                    run(async () => {
                      await api("automation/decision/" + id, { approve });
                      await mutate();
                      await refresh();
                    })
                  }
                >
                  {approve ? "تأیید" : "رد درخواست"}
                </button>
              ))}
          </div>
        )}
        {t.escalated && (
          <small className="late">به مسئول پیگیری ارجاع شد</small>
        )}
        {agent && t.channel === "phone" && (
          <div className="line">
            <Confirm
              title="تماس با مشتری"
              description="پس از تأیید، درخواست تماس با مشتری در صف قرار می‌گیرد."
              action="تماس برگشتی"
              danger={false}
              onConfirm={() =>
                run(async () => {
                  await api("callback/" + id, {});
                  setQueued(true);
                })
              }
            />
            {queued && <small role="status">تماس در صف قرار گرفت</small>}
          </div>
        )}
        {agent && tags.length > 0 && (
          <div className="tag-list">
            {tags
              .filter((a) => t.tags?.includes(a.id))
              .map((a) => (
                <button
                  type="button"
                  className="tag"
                  key={a.id}
                  aria-label={"برداشتن " + a.name}
                  onClick={() =>
                    change({ tags: t.tags?.filter((x) => x !== a.id) })
                  }
                >
                  <i style={{ background: a.color }} />
                  {a.name} ×
                </button>
              ))}
            <select
              aria-label="افزودن برچسب"
              value=""
              onChange={(e) =>
                change({ tags: [...(t.tags || []), Number(e.target.value)] })
              }
            >
              <option disabled value="">
                + برچسب
              </option>
              {tags
                .filter((a) => !t.tags?.includes(a.id))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        {!!t.answers?.length && (
          <details className="answers">
            <summary>مشخصات درخواست · {fa(t.answers.length)}</summary>
            {t.answers.map((a, i) => (
              <p key={i}>
                <b>{a.name}</b> · <bdi>{a.answer}</bdi>
              </p>
            ))}
          </details>
        )}
      </header>
      <div className="messages" ref={area}>
        {agent && (
          <small className={overdue(t) ? "late" : ""}>
            <Clock3 />
            {t.next_due
              ? "مهلت پاسخ بعدی " + date(t.next_due)
              : t.answered
                ? "اولین پاسخ " + date(t.answered)
                : "مهلت اولین پاسخ تا " + date(t.due)}
            {t.resolve_due && " · مهلت حل " + date(t.resolve_due)}
          </small>
        )}
        {visible?.before && (
          <button onClick={() => setHistory([...history, visible.before!])}>
            پیام‌های قدیمی‌تر
          </button>
        )}
        {!visible && (
          <p>{older.error ? "خطا در دریافت پیام‌ها" : "در حال دریافت…"}</p>
        )}
        {visible?.messages.map((m) => (
          <article
            key={m.id}
            className={m.internal ? "note" : m.author === me.id ? "own" : ""}
          >
            <div className="line">
              <Avatar name={m.name} />
              <b>
                <bdi>{m.name}</bdi>
              </b>
              {m.author === me.id && !m.internal && (
                <small className="self">شما</small>
              )}
              {m.internal && (
                <small className="private-label">
                  <LockKeyhole />
                  خصوصی
                </small>
              )}
              <time>{date(m.created)}</time>
            </div>
            <p dir="auto">{m.body}</p>
            {m.filename && (
              <a href={"/api/" + path + "/files/" + m.id}>{m.filename}</a>
            )}
          </article>
        ))}
        {cursor && (
          <div className="line">
            <button onClick={() => setHistory(history.slice(0, -1))}>
              پیام‌های جدیدتر
            </button>
            <button onClick={() => setHistory([])}>آخرین پیام‌ها</button>
          </div>
        )}
        {!agent && done(t) && (
          <div className="line">
            رضایت از پاسخ
            <div className="line" dir="ltr">
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  aria-label={String(score)}
                  onClick={() =>
                    run(async () => {
                      await api(path + "/score", { score });
                      await mutate();
                    })
                  }
                >
                  <Star fill={score <= (t.score || 0) ? "#ffc247" : "none"} />
                </button>
              ))}
            </div>
          </div>
        )}
        {!agent && done(t) && <Feedback ticket={id} run={run} />}
      </div>
      <form
        className={"compose " + (note ? "note" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          run(async () => {
            setSending(true);
            try {
              await api(path + "/messages", {
                body: text,
                internal: note,
                mentions: mentions[draftKey],
                file: await attachment(form),
              });
              setHistory([]);
              saveDraft(draftKey, "", text);
              mention((prev) => ({ ...prev, [draftKey]: [] }));
              setVersion((v) => v + 1);
              await Promise.all([mutate(), refresh()]);
            } finally {
              setSending(false);
            }
          });
        }}
      >
        <div className="line tabs">
          <button
            type="button"
            aria-pressed={!note}
            disabled={sending}
            className={!note ? "active" : ""}
            onClick={() => setNote(false)}
          >
            <MessagesSquare />
            پاسخ
          </button>
          {agent && (
            <button
              type="button"
              aria-pressed={note}
              disabled={sending}
              className={note ? "active" : ""}
              onClick={() => setNote(true)}
            >
              <LockKeyhole />
              یادداشت داخلی
            </button>
          )}
        </div>
        {agent && (
          <div className="mention-list">
            {(mentions[draftKey] || []).map((uid) => (
              <button
                key={uid}
                type="button"
                onClick={() =>
                  mention({
                    ...mentions,
                    [draftKey]: mentions[draftKey].filter((x) => x !== uid),
                  })
                }
              >
                @{people.find((p) => p.id === uid)?.name} ×
              </button>
            ))}
            {/@[^@\s]*$/.test(text) &&
              people
                .filter(
                  (p) =>
                    eligible(p) && p.name.includes(text.split("@").at(-1)!),
                )
                .slice(0, 5)
                .map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => {
                      mention({
                        ...mentions,
                        [draftKey]: Array.from(
                          new Set([...(mentions[draftKey] || []), p.id]),
                        ),
                      });
                      setText(text.slice(0, text.lastIndexOf("@")));
                    }}
                  >
                    {p.name}
                  </button>
                ))}
          </div>
        )}
        <textarea
          dir={text ? "auto" : "rtl"}
          aria-label={note ? "متن یادداشت" : "متن پاسخ"}
          value={text}
          required
          maxLength={12000}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            note
              ? "فقط همکاران شما این یادداشت را می‌بینند"
              : "پاسخ خود را بنویسید…"
          }
        />
        <div className="row">
          <div className="line">
            <Upload disabled={sending} key={version + draftKey} />
            {agent && (
              <InsertMacro
                ticket={t}
                run={run}
                insert={(body) => setText(text + body)}
              />
            )}
            {agent && articles.length > 0 && (
              <label className="upload">
                <BookOpen />
                دانشنامه
                <select
                  aria-label="درج از دانشنامه"
                  value=""
                  onChange={(e) => setText(text + e.target.value)}
                >
                  <option value="">انتخاب از دانشنامه</option>
                  {articles.map((a) => (
                    <option key={a.id} value={a.body}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <button
            className="primary"
            disabled={
              sending ||
              !text.trim() ||
              (agent && !note && ["pending", "rejected"].includes(t.approval))
            }
          >
            {sending ? "در حال ارسال…" : note ? "ثبت یادداشت" : "ارسال پاسخ"}
            <Send />
          </button>
        </div>
      </form>
    </section>
  );
}
