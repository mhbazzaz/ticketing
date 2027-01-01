import { Rules } from "./engine";
import { Confirm } from "./modal";
import { JalaliDate } from "./jalali-date";
import { formatJalali } from "./jalali";
import { MailCheck, Download } from "lucide-react";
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
  Pager,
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
    <section className="workspace stack settings workflow">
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
      {!!data?.flows.length && <h2>قوانین فعال</h2>}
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
          <Confirm
            action="حذف"
            title="حذف گردش کار"
            description={`گردش کار «${f.category}» برای تیکت‌های جدید حذف شود؟`}
            onConfirm={() => send("/" + f.id)}
          />
        </div>
      ))}
      <h2>تعطیلات تقویم کاری</h2>
      <form
        className="row holiday"
        onSubmit={(e) => {
          e.preventDefault();
          const date = values(e.currentTarget).date;
          if (!date) return;
          send("/holidays/" + date, {});
        }}
      >
        <label>
          تاریخ تعطیلی
          <JalaliDate name="date" label="تاریخ تعطیلی" required />
        </label>
        <button>ثبت تعطیلی</button>
      </form>
      {data?.days.map((day) => (
        <div key={day} className="row">
          {formatJalali(day, true)}
          <Confirm
            action="حذف"
            title="حذف تعطیلی"
            description={`روز ${formatJalali(day, true)} از تقویم تعطیلات حذف شود؟`}
            onConfirm={() => send("/holidays/" + day)}
          />
        </div>
      ))}
      <Rules {...{ people, categories, run }} />
    </section>
  );
}
export function Deliveries({ run }: { run: Run }) {
  const {
    data = [],
    mutate,
    error,
    isLoading,
  } = useSWR<
    {
      id: string;
      kind: string;
      sent: string;
      delivery?: string;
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
          delivery?: string;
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
      {error ? (
        <p role="alert">دریافت صف ارسال ممکن نشد</p>
      ) : isLoading ? (
        <p>در حال دریافت…</p>
      ) : (
        !data.length && (
          <div className="blank">
            <MailCheck />
            <h2>صف ارسال خالی است</h2>
            <p>
              وضعیت ارسال پیام‌ها و تعداد تلاش‌ها در این بخش نمایش داده می‌شود.
            </p>
          </div>
        )
      )}
      {data.map((j) => (
        <div className="row" key={j.id}>
          <b>
            {(
              {
                email: "ایمیل",
                sms: "پیامک",
                voice: "تماس",
                whatsapp: "واتس‌اپ",
              } as Record<string, string>
            )[j.kind] || j.kind}{" "}
            ·{" "}
            {j.ticket
              ? "تیکت " + fa(Number(j.ticket))
              : "ارسال " + fa(Number(j.id))}
          </b>
          <span
            className={
              "badge " + (j.sent ? "resolved" : j.failed ? "failed" : "waiting")
            }
          >
            {j.delivery === "delivered"
              ? "تحویل شد"
              : j.delivery === "failed"
                ? "تحویل ناموفق"
                : j.sent
                  ? "ارسال شد"
                  : j.failed
                    ? "ناموفق"
                    : "در صف"}{" "}
            · {fa(j.attempts)} تلاش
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
  const [page, setPage] = useState(1);
  const size = 10;
  const {
    data,
    error,
    isLoading,
  } = useSWR<{
    rows: Record<string, string>[];
    total: number;
    page: number;
    size: number;
  }>(
    "reports?" + query + "&page=" + page + "&size=" + size,
    (k: string) =>
      api<{
        rows: Record<string, string>[];
        total: number;
        page: number;
        size: number;
      }>(k),
  );
  const rows = data?.rows ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / size));
  return (
    <>
      <h2>گزارش بر اساس تاریخ ثبت</h2>
      <form
        className="row report"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          set(
            new URLSearchParams(
              Object.entries(values(e.currentTarget)).filter(([, v]) => !!v),
            ).toString(),
          );
        }}
      >
        <label>
          از
          <JalaliDate name="from" label="از تاریخ" />
        </label>
        <label>
          تا
          <JalaliDate name="to" label="تا تاریخ" />
        </label>
        <label>
          گروه‌بندی
          <select name="group">
            <Options
              map={{
                day: "روز",
                tag: "برچسب",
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
        <a href={"/api/reports/csv?" + query}>
          <Download /> خروجی CSV
        </a>
      </form>
      {error ? (
        <p role="alert">گزارش دریافت نشد. تاریخ شروع و پایان را بررسی کنید.</p>
      ) : isLoading ? (
        <p>در حال دریافت گزارش…</p>
      ) : !rows.length ? (
        <p>تیکتی در این بازه ثبت نشده است</p>
      ) : (
        <>
        <div className="table">
          <table aria-label="گزارش تیکت‌ها">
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
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>
                    {channels[r.label] ||
                      priorities[r.label] ||
                      status[r.label] ||
                      (/^\d{4}-\d{2}-\d{2}$/.test(r.label)
                        ? formatJalali(r.label, true)
                        : r.label)}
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
        <Pager
          page={page}
          pages={pages}
          onPage={setPage}
          label="صفحه‌بندی گزارش تاریخ ثبت"
        />
        </>
      )}
    </>
  );
}
