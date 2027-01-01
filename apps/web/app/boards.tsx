import { useState, useRef } from "react";
import useSWR from "swr";
import type { Widget, Board, Segment, Named, User } from "@desk/contracts";
import {
  api,
  fa,
  Run,
  values,
  date,
  status,
  channels,
  priorities,
} from "./common";
import { JalaliDate } from "./jalali-date";
import { csv } from "./export";
import { Confirm } from "./modal";
const names: Record<string, string> = {
  tickets: "تیکت‌ها",
  surveys: "نظرسنجی",
  calls: "تماس‌ها",
  knowledge: "دانشنامه",
  day: "روز",
  category: "خدمت",
  agent: "کارشناس",
  channel: "کانال",
  status: "وضعیت",
  priority: "اولویت",
  age: "عمر تیکت",
  source: "روش پاسخ",
  survey: "پرسشنامه",
  direction: "جهت تماس",
  article: "مقاله",
  outcome: "نتیجه",
  count: "تعداد",
  response: "پاسخ اول (دقیقه)",
  resolution: "زمان حل (دقیقه)",
  late: "نقض SLA (درصد)",
  csat: "رضایت",
  duration: "مدت (ثانیه)",
  points: "میانگین امتیاز",
  table: "جدول",
  bar: "میله‌ای",
  line: "خطی",
  kpi: "شاخص",
  ...status,
  ...priorities,
  ...channels,
  inbound: "ورودی",
  outbound: "خروجی",
};
const dims: Record<string, string[]> = {
  tickets: ["day", "category", "agent", "channel", "status", "priority", "age"],
  surveys: ["day", "category", "agent", "source", "survey"],
  calls: ["day", "category", "agent", "direction"],
  knowledge: ["day", "category", "article", "outcome"],
};
const metrics: Record<string, string[]> = {
  tickets: ["late", "response", "resolution", "csat"],
  surveys: ["points"],
  calls: ["duration"],
  knowledge: [],
};
const presets: Widget[] = [
  ["tickets", "day", "late"],
  ["tickets", "day", "response"],
  ["tickets", "day", "resolution"],
  ["tickets", "agent", "count"],
  ["tickets", "channel", "count"],
  ["tickets", "agent", "csat"],
  ["tickets", "age", "count"],
  ["surveys", "survey", "points"],
  ["knowledge", "outcome", "count"],
  ["calls", "direction", "count"],
].map(([dataset, group, metric]) => ({
  dataset,
  group,
  metric,
  wide: false,
  chart: "bar",
}));
const heading = (w: Widget) =>
  [w.dataset, w.metric, w.group, w.second]
    .filter(Boolean)
    .map((k) => names[k!])
    .join(" · ");
const options = (list: string[]) =>
  list.map((v) => (
    <option key={v} value={v}>
      {names[v]}
    </option>
  ));
function Panel({ w, seconds }: { w: Widget; seconds: number }) {
  const [label, choose] = useState<string>();
  const {
    data: rows = [],
    error,
    isLoading,
  } = useSWR<Segment[]>(
    ["chart", w],
    () => api("boards/query", { widget: w }),
    { refreshInterval: seconds * 1000 },
  );
  const { data: items, error: failed } = useSWR<
    Record<string, string | number>[]
  >(label === undefined ? null : ["segment", w, label], () =>
    api("boards/query", { widget: w, label }),
  );
  const max = rows.reduce((m, r) => Math.max(m, Math.abs(r.value ?? 0)), 1);
  return (
    <>
      <strong>{heading(w)}</strong>
      {error ? (
        <p className="empty">خطا در دریافت گزارش</p>
      ) : isLoading ? (
        <p className="empty">در حال دریافت…</p>
      ) : !rows.length ? (
        <div className="note-empty">
          <p>داده‌ای یافت نشد</p>
          <small>بازه یا خدمت را عوض کنید و دوباره اجرا کنید.</small>
        </div>
      ) : (
        <>
          {w.chart === "line" && (
            <svg viewBox="0 0 300 88" aria-label="روند تغییر">
              <polyline
                stroke="currentColor"
                strokeWidth="2"
                fill="none"
                points={rows
                  .map((r, i) => [
                    (i * 296) / Math.max(1, rows.length - 1) + 2,
                    84 - (80 * (r.value ?? 0)) / max,
                  ])
                  .join(" ")}
              />
            </svg>
          )}
          <div className={"segments " + w.chart}>
            {rows.map((r) => (
              <button
                key={r.label}
                onClick={() => choose(label === r.label ? undefined : r.label)}
                aria-expanded={r.label === label}
              >
                <span>
                  {r.label
                    .split(" / ")
                    .map((x) => (Object.hasOwn(names, x) ? names[x] : x))
                    .join(" / ")}
                </span>
                {w.chart === "bar" && (
                  <progress value={Math.abs(r.value ?? 0)} max={max} />
                )}
                <b>{r.value === null ? "—" : fa(r.value)}</b>
              </button>
            ))}
          </div>
          <button
            onClick={() =>
              csv("results", [
                ["group", w.metric, "total"],
                ...rows.map((r) => [r.label, r.value, r.total]),
              ])
            }
          >
            خروجی CSV
          </button>
        </>
      )}
      {label !== undefined && (
        <section>
          <b>{label} · ۲۰۰ مورد اخیر</b>
          {failed
            ? "دسترسی به جزئیات ممکن نیست"
            : items?.map(({ created, id, ...rest }, i) => (
                <p key={i}>
                  {date(String(created))} · {id && fa(Number(id))} ·{" "}
                  {Object.values(rest).join(" / ")}
                </p>
              ))}
        </section>
      )}
    </>
  );
}
const initial: Board = {
  name: "داشبورد من",
  widgets: presets.slice(3, 5),
  team: null,
  person: null,
  editable: false,
};
export function Boards({
  run,
  me,
  people,
  categories,
}: {
  run: Run;
  me: User;
  people: User[];
  categories: string[];
}) {
  const { data, mutate } = useSWR<{ boards: Board[]; teams: Named[] }>(
    "boards",
    api,
  );
  const [b, set] = useState(initial),
    [dataset, pick] = useState("tickets"),
    [seconds, refresh] = useState(60),
    [wall, show] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const owner = !b.id || b.owner === me.id,
    edit = owner || b.editable;
  function widgets(widgets: Widget[]) {
    set({ ...b, widgets });
  }
  const content = (
    <div className="board-grid">
      {b.widgets.map((w, i) => (
        <section
          className="stack question"
          key={i + JSON.stringify(w)}
          style={{ gridColumn: w.wide ? "1/-1" : undefined }}
        >
          <Panel w={w} seconds={seconds} />
          {edit && !wall && (
            <div className="row">
              <button
                disabled={!i}
                onClick={() => {
                  const copy = b.widgets.slice();
                  copy.splice(i - 1, 0, ...copy.splice(i, 1));
                  widgets(copy);
                }}
              >
                جلوتر
              </button>
              <button
                onClick={() =>
                  widgets(
                    b.widgets.map((v, j) =>
                      j === i ? { ...w, wide: !w.wide } : v,
                    ),
                  )
                }
              >
                {w.wide ? "نیم‌عرض" : "تمام‌عرض"}
              </button>
              <button
                onClick={() => widgets(b.widgets.filter((_, j) => i !== j))}
              >
                برداشتن
              </button>
            </div>
          )}
        </section>
      ))}
    </div>
  );
  return (
    <section className="stack breakdown boards">
      <h2>گزارش‌ها و داشبوردهای شخصی</h2>
      <p className="section-lead">
        داشبورد را انتخاب کنید، گزارش اضافه کنید و در پایان ذخیره کنید.
      </p>
      <div className="board-toolbar">
        <label>
          داشبورد
          <select
            value={b.id ?? ""}
            onChange={(e) =>
              set(data?.boards.find((x) => x.id === +e.target.value) ?? initial)
            }
          >
            <option value="">داشبورد تازه</option>
            {data?.boards.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          تازه‌سازی (ثانیه)
          <select value={seconds} onChange={(e) => refresh(+e.target.value)}>
            {[15, 30, 60, 120, 300].map((n) => (
              <option key={n} value={n}>
                {fa(n)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            show(true);
            ref.current?.showModal();
          }}
        >
          نمایش تمام‌صفحه
        </button>
      </div>
      <dialog className="wall" ref={ref} onClose={() => show(false)}>
        <div className="row">
          <h2>{b.name}</h2>
          <button onClick={() => ref.current?.close()}>خروج از نمایش</button>
        </div>
        {wall && content}
      </dialog>
      {edit && (
        <>
          <details>
            <summary>افزودن گزارش</summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const d = values(e.currentTarget);
                widgets([
                  ...b.widgets,
                  {
                    dataset,
                    group: d.dimension,
                    second: d.extra || undefined,
                    metric: d.metric,
                    chart: d.chart,
                    category: d.service || undefined,
                    from: d.start || undefined,
                    to: d.end || undefined,
                    wide: false,
                  },
                ]);
              }}
            >
              <div className="field-grid">
                <label>
                  داده
                  <select
                    value={dataset}
                    onChange={(e) => pick(e.target.value)}
                  >
                    {options(Object.keys(dims))}
                  </select>
                </label>
                <label>
                  گروه
                  <select name="dimension">{options(dims[dataset])}</select>
                </label>
                <label>
                  گروه دوم
                  <select name="extra">
                    <option value="">ندارد</option>
                    {options(dims[dataset])}
                  </select>
                </label>
                <label>
                  سنجه
                  <select name="metric">
                    {options(["count", ...metrics[dataset]])}
                  </select>
                </label>
                <label>
                  نمودار
                  <select name="chart">
                    {options(["bar", "line", "table", "kpi"])}
                  </select>
                </label>
                <label>
                  خدمت
                  <select name="service">
                    <option value="">همه</option>
                    {categories.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  از
                  <JalaliDate name="start" label="از تاریخ" />
                </label>
                <label>
                  تا
                  <JalaliDate name="end" label="تا تاریخ" />
                </label>
              </div>
              <div className="row board-range">
                <button disabled={b.widgets.length >= 16}>افزودن</button>
              </div>
            </form>
            <div className="preset-list">
              <small>گزارش‌های آماده</small>
              <div className="row">
                {presets.map((w) => (
                  <button
                    key={heading(w)}
                    type="button"
                    disabled={b.widgets.length >= 16}
                    onClick={() => widgets([...b.widgets, w])}
                  >
                    {heading(w)}
                  </button>
                ))}
              </div>
            </div>
          </details>
          <div className="board-save">
            <label>
              نام
              <input
                value={b.name}
                onChange={(e) => set({ ...b, name: e.target.value })}
              />
            </label>
            {owner && (
              <>
                <label>
                  اشتراک با تیم
                  <select
                    value={b.team ?? ""}
                    onChange={(e) =>
                      set({ ...b, team: +e.target.value || null })
                    }
                  >
                    <option value="">ندارد</option>
                    {data?.teams.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  اشتراک با همکار
                  <select
                    value={b.person ?? ""}
                    onChange={(e) =>
                      set({ ...b, person: +e.target.value || null })
                    }
                  >
                    <option value="">ندارد</option>
                    {people
                      .filter((p) => p.role !== "customer")
                      .map((t) => (
                        <option value={t.id} key={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={b.editable}
                    onChange={(e) => set({ ...b, editable: e.target.checked })}
                  />
                  اجازه ویرایش
                </label>
              </>
            )}
            <button
              className="primary"
              disabled={!b.widgets.length}
              onClick={() =>
                run(async () => {
                  set(await api<Board>("boards", b));
                  await mutate();
                })
              }
            >
              ذخیره داشبورد
            </button>
            {owner && b.id && (
              <Confirm
                title="حذف داشبورد"
                action="حذف داشبورد"
                description={b.name}
                onConfirm={() =>
                  run(async () => {
                    await api("boards/" + b.id, undefined, "DELETE");
                    set(initial);
                    await mutate();
                  })
                }
              />
            )}
          </div>
        </>
      )}
      {!wall && content}
    </section>
  );
}
