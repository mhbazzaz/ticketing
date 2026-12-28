import { Report } from "./operations";
import useSWR, { useSWRConfig } from "swr";
import { useState } from "react";
import type { Article, Rule, Ticket } from "@desk/contracts";
import { api, Avatar, Credentials, values, fa, done, status } from "./common";
import type { Props } from "./thread";
export function Workspace({
  categories,
  services,
  page,
  tickets,
  me,
  people,
  run,
}: Props & { page: number; tickets: Ticket[] }) {
  const { mutate } = useSWRConfig();
  const { data: articles = [] } = useSWR<Article[]>(
    page === 1 ? "articles" : null,
    (k: string) => api<Article[]>(k),
  );
  const { data: rules = [] } = useSWR<Rule[]>(
    page === 4 ? "rules" : null,
    (k: string) => api<Rule[]>(k),
  );
  const [q, set] = useState("");
  const admin = me.role === "admin";
  const scores = tickets.flatMap((t) => (t.score ? [t.score] : []));
  const metrics = {
    "کل تیکت‌ها": fa(tickets.length),
    "در دست پیگیری": fa(tickets.filter((t) => !done(t)).length),
    "عبور از مهلت پاسخ": fa(
      tickets.filter(
        (t) =>
          Date.parse(t.due) <
          (t.answered ? Date.parse(t.answered) : Date.now()),
      ).length,
    ),
    "تأخیر در پاسخ بعدی": fa(
      tickets.reduce(
        (n, t) =>
          n +
          t.missed_replies +
          Number(!!t.next_due && Date.parse(t.next_due) < Date.now()),
        0,
      ),
    ),
    "تأخیر در حل": fa(
      tickets.filter(
        (t) =>
          t.resolve_due &&
          Date.parse(t.resolve_due) <
            (t.resolved_at ? Date.parse(t.resolved_at) : Date.now()),
      ).length,
    ),
    "میانگین رضایت از ۵": scores.length
      ? (scores.reduce((a, b) => a + b, 0) / scores.length).toLocaleString(
          "fa-IR",
          { maximumFractionDigits: 1 },
        )
      : "—",
  };
  const path =
    page === 1
      ? "articles"
      : page === 2
        ? "agents"
        : page === 5
          ? "services"
          : "rules";
  function remove(key: string | number) {
    if (confirm("حذف شود؟"))
      run(async () => {
        await api(path + "/" + encodeURIComponent(key), undefined, "DELETE");
        await mutate(path);
      });
  }
  return (
    <section className="workspace stack">
      {page === 3 ? (
        <>
          <div className="metrics">
            {Object.entries(metrics).map(([k, v]) => (
              <div key={k}>
                {k}
                <h1>{v}</h1>
              </div>
            ))}
          </div>
          <Report />
          <h2>وضعیت تیکت‌ها</h2>
          {Object.entries(status).map(([k, v]) => {
            const n = tickets.filter((t) => t.status === k).length;
            return (
              <div key={k} className="row">
                {v}
                <progress value={n} max={tickets.length || 1} />
                {fa(n)}
              </div>
            );
          })}
          <h2>بار کاری کارشناسان</h2>
          {people
            .filter((p) => p.role !== "customer")
            .map((p) => (
              <div className="row" key={p.id}>
                {p.name}
                <b>
                  {fa(
                    tickets.filter((t) => t.agent === p.id && !done(t)).length,
                  )}{" "}
                  تیکت فعال
                </b>
              </div>
            ))}
        </>
      ) : (
        <>
          {(admin ||
            (page === 1 &&
              me.role === "agent" &&
              me.permissions?.includes("publish"))) && (
            <details>
              <summary>
                {page === 1
                  ? "انتشار یا به‌روزرسانی مقاله با همان عنوان"
                  : page === 2
                    ? "افزودن کارشناس"
                    : page === 5
                      ? "افزودن یا ویرایش خدمت"
                      : "تعریف یا تغییر قانون"}
              </summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const data = values(form);
                  run(async () => {
                    await api(
                      path,
                      page === 4
                        ? {
                            ...data,
                            calendar: !!data.calendar,
                            agent: Number(data.agent),
                            hours: Number(data.hours),
                            followup: Number(data.followup),
                            resolution: Number(data.resolution),
                          }
                        : data,
                    );
                    form.reset();
                    await mutate(page === 2 ? "people" : path);
                  });
                }}
              >
                {page !== 2 && page !== 5 && (
                  <label>
                    دسته‌بندی
                    <select name="category">
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                )}
                {page === 1 ? (
                  <>
                    <label>
                      عنوان
                      <input required name="title" />
                    </label>
                    <label>
                      متن
                      <textarea rows={5} required name="body" />
                    </label>
                  </>
                ) : page === 5 ? (
                  <>
                    <label>
                      نام خدمت
                      <input name="category" required minLength={2} />
                    </label>
                    <label>
                      توضیح
                      <input name="description" required minLength={2} />
                    </label>
                    <label>
                      عنوان فیلد الزامی در فرم تیکت (اختیاری)
                      <input name="field" />
                    </label>
                  </>
                ) : page === 2 ? (
                  <Credentials name />
                ) : (
                  <>
                    <label>
                      کارشناس
                      <select name="agent">
                        {people
                          .filter((p) => p.role !== "customer")
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="check">
                      <input type="checkbox" name="calendar" />
                      فقط ساعت کاری (شنبه تا چهارشنبه، ۹ تا ۱۷ تهران)
                    </label>
                    <label>
                      مهلت اولین پاسخ به ساعت
                      <input
                        required
                        type="number"
                        min="1"
                        max="720"
                        name="hours"
                      />
                    </label>
                    <label>
                      مهلت پاسخ بعدی به ساعت
                      <input
                        required
                        type="number"
                        name="followup"
                        min="1"
                        max="720"
                        defaultValue={8}
                      />
                    </label>
                    <label>
                      مهلت حل به ساعت
                      <input
                        required
                        type="number"
                        name="resolution"
                        min="1"
                        max="8760"
                        defaultValue={72}
                      />
                    </label>
                  </>
                )}
                <button className="primary">ذخیره</button>
              </form>
            </details>
          )}
          {page !== 4 && page !== 5 && (
            <input
              placeholder="جستجو…"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
          )}
          {page === 1 ? (
            articles
              .filter((a) => (a.title + a.body + a.category).includes(q))
              .map((a) => (
                <details key={a.id}>
                  <summary>
                    {a.title} · {a.category}
                  </summary>
                  <p>{a.body}</p>
                  {admin && <button onClick={() => remove(a.id)}>حذف</button>}
                </details>
              ))
          ) : page === 2 ? (
            people
              .filter((p) => (p.name + p.email).includes(q))
              .map((p) => (
                <div className="line person" key={p.id}>
                  <Avatar name={p.name} />
                  {p.name}
                  <time>{p.email}</time>
                  {
                    { customer: "مشتری", agent: "کارشناس", admin: "مدیر" }[
                      p.role
                    ]
                  }
                </div>
              ))
          ) : page === 5 ? (
            services.map((s) => (
              <div key={s.category}>
                <b>{s.category}</b> · {s.description}{" "}
                {s.field && " · " + s.field}
              </div>
            ))
          ) : rules.length ? (
            rules.map((r) => (
              <div className="row" key={r.category}>
                {r.category} · {people.find((p) => p.id === r.agent)?.name} ·
                پاسخ اول {fa(r.hours)}، بعدی {fa(r.followup)}، حل{" "}
                {fa(r.resolution)} ساعت {r.calendar ? "کاری" : "پیوسته"}
                <button onClick={() => remove(r.category)}>حذف</button>
              </div>
            ))
          ) : (
            <p>برای ارجاع خودکار تیکت‌های جدید، یک قانون تعریف کنید.</p>
          )}
        </>
      )}
    </section>
  );
}
