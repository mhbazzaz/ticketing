import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type {
  MenuItem,
  PrintSettings,
  Ticket,
  Branding,
  Entry,
  FieldAnswer,
  Extension,
  CustomRecord,
  Agenda,
  IntakeField,
  Organization,
  User,
} from "@desk/contracts";
import {
  api,
  Run,
  fa,
  date,
  values,
  priorities,
  status,
  channels,
} from "./common";
import { Modal } from "./modal";
import { csv } from "./export";
import { Printer } from "lucide-react";
type Layout = { print: PrintSettings; menu: MenuItem[] };
export const useLayout = () => useSWR<Layout>("layout", api);
const attrs = {
  category: "خدمت",
  status: "وضعیت",
  priority: "اولویت",
  channel: "کانال",
  customer: "مشتری",
  created: "تاریخ",
};
export function PrintTicket({ t, run }: { t: Ticket; run: Run }) {
  const { data: layout } = useLayout(),
    { data: b } = useSWR<Branding>("branding", api);
  type Doc = {
    answers: FieldAnswer[];
    messages: Pick<Entry, "id" | "name" | "body" | "created">[];
  };
  const [doc, set] = useState<Doc>();
  const val = {
    category: t.category,
    status: status[t.status],
    priority: priorities[t.priority],
    channel: channels[t.channel] ?? t.channel,
    customer: t.customer,
    created: date(t.created),
  };
  return (
    <>
      <button
        aria-label="پیش‌نمایش چاپ"
        onClick={() => run(async () => set(await api<Doc>("print/" + t.id)))}
      >
        <Printer />
      </button>
      {doc && (
        <Modal title="پیش‌نمایش چاپ" close={() => set(undefined)}>
          <div className="printable stack">
            {b?.logo && <img src={b.logo} width={52} alt="" />}
            <h2>
              {b?.name} · {fa(t.id)} · {t.subject}
            </h2>
            {layout?.print.attributes.map((k) => (
              <p key={k}>
                {attrs[k as keyof typeof attrs]} · {val[k as keyof typeof val]}
              </p>
            ))}
            {doc.answers.map((x, i) => (
              <p key={i}>
                {x.name} · {x.answer}
              </p>
            ))}
            {doc.messages.map((x) => (
              <article key={x.id}>
                <strong>
                  {x.name} · {date(x.created)}
                </strong>
                <p style={{ whiteSpace: "pre-wrap" }}>{x.body}</p>
              </article>
            ))}
            <button onClick={() => window.print()}>چاپ</button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Calendar({
  people,
  open,
}: {
  people: User[];
  open: (id: number) => void;
}) {
  const [query, set] = useState("");
  const { data } = useSWR<Agenda>("agenda?" + query, api, {
    refreshInterval: 60000,
  });
  return (
    <section className="workspace settings stack">
      <h2>تقویم تیم</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          set(
            new URLSearchParams(
              Object.entries(values(e.currentTarget)).filter(([, v]) => v),
            ).toString(),
          );
        }}
      >
        <select name="team" aria-label="تیم">
          <option value="">همه تیم‌ها</option>
          {data?.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select name="agent" aria-label="کارشناس">
          <option value="">همه کارشناسان</option>
          {people
            .filter((x) => x.role !== "customer")
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
        <button>نمایش</button>
      </form>
      {data?.shifts.map((s) => (
        <details key={s.team}>
          <summary>
            {s.team} · {s.name} · {s.zone}
          </summary>
          {Object.entries(s.week).map(([d, h]) => (
            <p key={d}>
              {
                [
                  "یکشنبه",
                  "دوشنبه",
                  "سه‌شنبه",
                  "چهارشنبه",
                  "پنجشنبه",
                  "جمعه",
                  "شنبه",
                ][+d]
              }{" "}
              · {h.join(" – ")}
            </p>
          ))}
        </details>
      ))}
      {!data?.events.length
        ? "فعالیتی نیست"
        : data.events.map((a, i) => (
            <div className="row" key={i}>
              <time>{date(a.due)}</time>
              <strong>
                {
                  (
                    {
                      meeting: "جلسه",
                      call: "تماس",
                      task: "وظیفه",
                      sla: "مهلت",
                    } as Record<string, string>
                  )[a.kind]
                }
              </strong>
              {a.title} · {people.find((p) => p.id === a.person)?.name}
              <button onClick={() => open(a.ticket)}>
                تیکت {fa(a.ticket)}
              </button>
            </div>
          ))}
    </section>
  );
}
const roles = (
  <>
    <option value="admin">مدیر</option>
    <option value="agent">کارشناس</option>
    <option value="customer">مشتری</option>
  </>
);
const options = (names: string[]) =>
  names.map((n, i) => (
    <option value={i} key={i}>
      {n}
    </option>
  ));
function Templates({
  run,
  pages,
  categories,
}: {
  run: Run;
  pages: string[];
  categories: string[];
}) {
  const { data: layout, mutate } = useLayout(),
    { data: o } = useSWR<Organization>("organization", api),
    { data: fields = [] } = useSWR<IntakeField[]>("fields", api);
  const { mutate: refresh } = useSWRConfig();
  return (
    <>
      <details>
        <summary>منو و میان‌برها</summary>
        <p>
          Alt + N تیکت جدید · Alt + S جستجو · Alt + R پاسخ · Alt + J تیکت بعدی
        </p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            run(async () => {
              await api("layout/menu", {
                ...d,
                section: +d.section,
                position: +d.position,
                hidden: !!d.hidden,
              });
              await mutate();
            });
          }}
        >
          <label>
            نقش<select name="role">{roles}</select>
          </label>
          <label>
            بخش<select name="section">{options(pages)}</select>
          </label>
          <input name="label" required placeholder="عنوان جدید" />
          <label>
            ترتیب
            <input type="number" name="position" min={0} defaultValue={0} />
          </label>
          <label>
            <input type="checkbox" name="hidden" />
            پنهان
          </label>
          <button>ذخیره منو</button>
        </form>
      </details>
      <details>
        <summary>مجوز فرم خدمات</summary>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              await api("layout/form", {
                category: f.get("category"),
                roles: f.getAll("roles"),
                companies: f.getAll("companies").map(Number),
              });
              await refresh("fields");
            });
          }}
        >
          <select aria-label="خدمت" name="category">
            {categories.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <label>
            نقش‌های مجاز
            <select name="roles" multiple>
              {roles}
            </select>
          </label>
          <label>
            شرکت‌های مجاز
            <select name="companies" multiple>
              {o?.companies.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button>ذخیره دسترسی فرم</button>
        </form>
      </details>
      <details>
        <summary>الگوی چاپ</summary>
        {layout && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(async () => {
                await api("layout/print", {
                  fields: f.getAll("fields").map(Number),
                  attributes: f.getAll("attributes"),
                });
                await mutate();
              });
            }}
          >
            {Object.entries(attrs).map(([v, n]) => (
              <label key={v}>
                <input
                  type="checkbox"
                  name="attributes"
                  value={v}
                  defaultChecked={layout.print.attributes.includes(v)}
                />
                {n}
              </label>
            ))}
            {fields
              .filter((f) => !f.staff_only)
              .map((f) => (
                <label key={f.category + f.id}>
                  <input
                    type="checkbox"
                    name="fields"
                    value={f.id}
                    defaultChecked={layout.print.fields.includes(f.id)}
                  />
                  {f.category} · {f.name}
                </label>
              ))}
            <button>ذخیره چاپ</button>
          </form>
        )}
      </details>
    </>
  );
}
export function Extensions({
  run,
  me,
  pages,
  categories,
}: {
  run: Run;
  me: User;
  pages: string[];
  categories: string[];
}) {
  const { data = [], mutate } = useSWR<Extension[]>("modules", api);
  const [id, pick] = useState(0),
    m = data.find((x) => x.id === id);
  const { data: rows = [], mutate: reload } = useSWR<CustomRecord[]>(
    id ? "records/" + id : null,
    api,
  );
  return (
    <section className="workspace settings stack">
      {me.role === "admin" && (
        <>
          <Templates {...{ run, pages, categories }} />
          <details>
            <summary>ساخت ماژول</summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run(async () => {
                  const r = await api<{ id: number }>("modules", {
                    name: f.get("name"),
                    fields: String(f.get("fields")).split("\n").filter(Boolean),
                    readers: f.getAll("readers"),
                    writers: f.getAll("writers"),
                  });
                  await mutate();
                  pick(r.id);
                });
              }}
            >
              <input name="name" required placeholder="نام ماژول" />
              <textarea
                name="fields"
                required
                placeholder="هر فیلد در یک سطر"
              />
              <div className="row">
                {["readers", "writers"].map((n, i) => (
                  <label key={n}>
                    {i ? "ثبت" : "مشاهده"}
                    <select multiple name={n} defaultValue={["admin"]}>
                      {roles}
                    </select>
                  </label>
                ))}
              </div>
              <button>ساخت ماژول جدید</button>
            </form>
          </details>
        </>
      )}
      <h2>ماژول‌ها</h2>
      {!data.length ? (
        "ماژولی در دسترس نیست"
      ) : (
        <select
          aria-label="ماژول"
          value={id}
          onChange={(e) => pick(+e.target.value)}
        >
          <option value="">انتخاب ماژول</option>
          {data.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      {m?.writable && (
        <form
          key={m.id}
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              d = values(form);
            run(async () => {
              await api("records/" + id, {
                content: Object.fromEntries(m.fields.map((k, i) => [k, d[i]])),
                ticket: +d.ticket || null,
                company: +d.company || null,
              });
              form.reset();
              await reload();
            });
          }}
        >
          {m.fields.map((k, i) => (
            <label key={i}>
              {k}
              <input name={String(i)} required maxLength={4000} />
            </label>
          ))}
          <input name="ticket" type="number" placeholder="شماره تیکت" />
          <input name="company" type="number" placeholder="شناسه شرکت" />
          <button>ثبت رکورد</button>
        </form>
      )}
      {m &&
        (!rows.length
          ? "رکوردی ثبت نشده"
          : rows.map((r) => (
              <details key={r.id}>
                <summary>
                  {fa(r.id)} · {r.content[m.fields[0]]}
                </summary>
                {m.fields.map((k) => (
                  <p key={k}>
                    {k} · {r.content[k]}
                  </p>
                ))}
                {r.ticket && "تیکت " + fa(r.ticket)}{" "}
                {r.company && "شرکت " + fa(r.company)}
              </details>
            )))}
    </section>
  );
}
export function FieldReport() {
  const { data = [] } = useSWR<IntakeField[]>("fields", api);
  const [id, pick] = useState(0);
  const { data: rows = [] } = useSWR<{ answer: string; total: number }[]>(
    id ? "field-report/" + id : null,
    api,
  );
  return (
    <details>
      <summary>گزارش فیلدهای فرم</summary>
      <select
        aria-label="فیلد گزارش"
        value={id}
        onChange={(e) => pick(+e.target.value)}
      >
        <option value="">انتخاب فیلد</option>
        {data.map((x) => (
          <option key={x.id + x.category} value={x.id}>
            {x.category} · {x.name}
          </option>
        ))}
      </select>
      {rows.map((r) => (
        <p key={r.answer}>
          {r.answer} · {fa(r.total)}
        </p>
      ))}
      {id > 0 && (
        <button
          onClick={() =>
            csv("fields", [
              ["answer", "total"],
              ...rows.map((r) => [r.answer, r.total]),
            ])
          }
        >
          خروجی CSV
        </button>
      )}
    </details>
  );
}
