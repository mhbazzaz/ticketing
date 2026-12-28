import { useState } from "react";
import useSWR from "swr";
import {
  api,
  Run,
  fa,
  values,
  channels,
  priorities,
  Options,
  status,
} from "./common";
import type { User } from "@desk/contracts";
type Flow = {
  id: number;
  category: string;
  channel: string;
  priority: string;
  approval: boolean;
  agent: number;
  escalate: number;
};
export function Automation({
  people,
  categories,
  run,
}: {
  people: User[];
  categories: string[];
  run: Run;
}) {
  const { data, mutate } = useSWR<{ flows: Flow[]; days: string[] }>(
    "automation",
    (k: string) => api<{ flows: Flow[]; days: string[] }>(k),
  );
  const options = people
    .filter((p) => p.role !== "customer")
    .map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    ));
  function send(path: string, value?: object) {
    run(async () => {
      await api("automation" + path, value, value ? "POST" : "DELETE");
      await mutate();
    });
  }
  return (
    <section className="workspace stack">
      <h2>گردش کار هنگام ثبت تیکت</h2>
      <p>
        جدیدترین قانون منطبق اجرا می‌شود. در صورت تأخیر، تیکت با اولویت فوری به
        مسئول پیگیری می‌رسد.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          send("", {
            category: d.category,
            channel: d.channel || null,
            priority: d.priority || null,
            agent: Number(d.agent) || null,
            escalate: Number(d.escalate) || null,
            approval: !!d.approval,
          });
        }}
      >
        <div className="row">
          <label>
            خدمت
            <select name="category">
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            کانال
            <select name="channel">
              <option value="">همه</option>
              <Options
                map={{ ...channels, sms: "پیامک", whatsapp: "واتس‌اپ" }}
              />
            </select>
          </label>
          <label>
            اولویت
            <select name="priority">
              <option value="">همه</option>
              <Options map={priorities} />
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            ارجاع به
            <select name="agent">
              <option value="">پیش‌فرض</option>
              {options}
            </select>
          </label>
          <label>
            مسئول پیگیری تأخیر
            <select name="escalate">
              <option value="">بدون تغییر</option>
              {options}
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" name="approval" />
          تأیید پیش از پاسخ یا بستن تیکت
        </label>
        <button className="primary">افزودن قانون</button>
      </form>
      {data?.flows.map((f) => (
        <div key={f.id} className="row">
          <span>
            {[
              f.category,
              priorities[f.priority],
              channels[f.channel] || f.channel,
              people.find((p) => p.id === f.agent)?.name,
              f.approval && "نیازمند تأیید",
              f.escalate &&
                "پیگیری با " + people.find((p) => p.id === f.escalate)?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <button onClick={() => send("/" + f.id)}>حذف</button>
        </div>
      ))}
      <h2>تعطیلات تقویم کاری</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          send("/holidays/" + values(e.currentTarget).date, {});
        }}
      >
        <input name="date" required type="date" />
        <button>ثبت تعطیلی</button>
      </form>
      {data?.days.map((day) => (
        <div key={day} className="row">
          {day}
          <button onClick={() => send("/holidays/" + day)}>حذف</button>
        </div>
      ))}
    </section>
  );
}
export function Deliveries({ run }: { run: Run }) {
  const { data = [], mutate } = useSWR<
    {
      id: string;
      kind: string;
      sent: string;
      failed: boolean;
      attempts: number;
      ticket: number;
    }[]
  >(
    "deliveries",
    (k: string) =>
      api<
        {
          id: string;
          kind: string;
          sent: string;
          failed: boolean;
          attempts: number;
          ticket: number;
        }[]
      >(k),
    { refreshInterval: 8000 },
  );
  return (
    <section className="workspace stack">
      <h2>صد ارسال اخیر</h2>
      {!data.length && <p>صف ارسال خالی است.</p>}
      {data.map((j) => (
        <div className="row" key={j.id}>
          <b>
            {j.kind} · {j.ticket ? "تیکت " + j.ticket : "بازیابی رمز"}
          </b>
          <span>
            {j.sent ? "ارسال شد" : j.failed ? "ناموفق" : "در صف"} ·{" "}
            {fa(j.attempts)} تلاش
          </span>
          {j.failed && j.ticket && (
            <button
              onClick={() =>
                run(async () => {
                  await api("deliveries/" + j.id, {});
                  await mutate();
                })
              }
            >
              تلاش دوباره
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
export function Report() {
  const [query, set] = useState("group=day");
  const { data = [] } = useSWR<Record<string, string>[]>(
    "reports?" + query,
    (k: string) => api<Record<string, string>[]>(k),
  );
  return (
    <>
      <h2>گزارش بر اساس تاریخ ثبت</h2>
      <form
        className="row report"
        onSubmit={(e) => {
          e.preventDefault();
          set(
            new URLSearchParams(
              Object.entries(values(e.currentTarget)).filter(([, v]) => !!v),
            ).toString(),
          );
        }}
      >
        <label>
          از
          <input type="date" name="from" />
        </label>
        <label>
          تا
          <input type="date" name="to" />
        </label>
        <label>
          گروه‌بندی
          <select name="group">
            <Options
              map={{
                day: "روز",
                agent: "کارشناس",
                category: "خدمت",
                priority: "اولویت",
                channel: "کانال",
                status: "وضعیت",
              }}
            />
          </select>
        </label>
        <button className="primary">اجرا</button>
        <a href={"/api/reports/csv?" + query}>خروجی CSV</a>
      </form>
      <div className="table">
        <table>
          <thead>
            <tr>
              {[
                "گروه",
                "کل",
                "پایان‌یافته",
                "پاسخ (دقیقه)",
                "حل (دقیقه)",
                "تأخیر",
                "رضایت",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.label}>
                <td>
                  {channels[r.label] ||
                    priorities[r.label] ||
                    status[r.label] ||
                    r.label}
                </td>
                {[
                  "total",
                  "finished",
                  "response_minutes",
                  "resolution_minutes",
                  "late",
                  "satisfaction",
                ].map((k) => (
                  <td key={k}>{r[k] === null ? "—" : fa(Number(r[k]))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
