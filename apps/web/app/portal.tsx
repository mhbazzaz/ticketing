import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type {
  Article,
  Branding,
  Catalog,
  Organization,
  PortalHome,
  Tag,
  TicketPage,
} from "@desk/contracts";
import { api, fa, Run, values } from "./common";
import { JalaliDate } from "./jalali-date";
import { formatJalali } from "./jalali";
import { RichText } from "./rich-text";
import { Confirm } from "./modal";
import { Search, Download } from "lucide-react";
import type { ReactNode } from "react";
import { AdminPanel, AdminShell } from "./admin-shell";

export function BrandingEffects() {
  const { data } = useSWR<Branding>("branding", api);
  useEffect(() => {
    if (!data) return;
    const html = document.documentElement;
    if (data.color) html.style.setProperty("--brand-fill", data.color);
    else html.style.removeProperty("--brand-fill");
    document.title = data.name + " | میز پشتیبانی";
    const link = document.createElement("link");
    if (data.icon) {
      link.rel = "icon";
      link.href = data.icon;
      document.head.append(link);
    }
    return () => link.remove();
  }, [data]);
  return null;
}
const labels = {
  knowledge: "دانشنامه",
  tickets: "تیکت‌ها",
  announcements: "اطلاعیه‌ها",
  surveys: "نظرسنجی‌ها",
};
export function CustomerHome({
  create,
  inbox,
}: {
  create: (kind?: "complaint" | "purchase", category?: string) => void;
  inbox: (id?: number) => void;
}) {
  const { data } = useSWR<PortalHome>("portal", api);
  const { data: articles = [] } = useSWR<Article[]>("articles", api);
  const { data: recent } = useSWR<TicketPage>("tickets/queue?take=5", api);
  const { data: finished } = useSWR<TicketPage>(
    "tickets/queue?view=finished&take=5",
    api,
  );
  const [q, set] = useState(""),
    [category, choose] = useState("");
  if (!data) return <p className="empty">در حال دریافت…</p>;
  const { policy, plans, notices, files } = data;
  const blocked =
    policy.contracts && !plans.some((p) => !p.quota || p.used < p.quota);
  const matches = articles.filter(
    (a) =>
      (!category || category === a.category) &&
      [a.title, a.body, ...a.tags]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <section className="workspace stack settings portal-home">
      {policy.sections.includes("knowledge") && (
        <div className="hero stack">
          <h2>جستجو در راهنماها</h2>
          <label className="search">
            <Search />
            <input
              placeholder="جستجو در راهنماها…"
              aria-label="جستجو در راهنماها"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <div className="tag-list">
            {["", ...new Set(articles.map((a) => a.category))].map((c) => (
              <button
                key={c}
                aria-pressed={category === c}
                onClick={() => choose(c)}
              >
                {c || "همه"}
              </button>
            ))}
          </div>
          {matches.slice(0, 8).map((a) => (
            <details key={a.id}>
              <summary>{a.title}</summary>
              <RichText article={a} />
            </details>
          ))}
          {!matches.length && (
            <div className="note-empty">
              <p>راهنمایی پیدا نشد</p>
              <small>عبارت دیگری جستجو کنید یا تیکت ثبت کنید.</small>
            </div>
          )}
        </div>
      )}
      <div className="row">
        <button className="primary" disabled={blocked} onClick={() => create()}>
          هنوز کمک می‌خواهید؟ ثبت تیکت
        </button>
        <button onClick={() => inbox()}>مشاهده صندوق</button>
      </div>
      {blocked && (
        <p className="late" role="alert">
          قرارداد فعال یا سهمیه برای ثبت درخواست ندارید.
        </p>
      )}
      {policy.contracts &&
        plans.map((p) => (
          <small key={p.id} className={p.remaining <= 7 ? "late" : ""}>
            {p.categories.join("، ")} · پایان قرارداد{" "}
            {formatJalali(p.ends, true)}{" "}
            {p.quota && " · سهمیه باقی‌مانده " + fa(p.quota - p.used)}
          </small>
        ))}
      {policy.sections.includes("announcements") &&
        notices.map((n) => (
          <article key={n.id}>
            <h2>{n.title}</h2>
            <p>{n.body}</p>
          </article>
        ))}
      {policy.sections.includes("tickets") && (
        <>
          <h2>درخواست‌های اخیر</h2>
          {!recent?.items.length && (
            <div className="note-empty">
              <p>تیکتی پیدا نشد</p>
              <small>اگر نیاز به پیگیری دارید، تیکت جدید ثبت کنید.</small>
            </div>
          )}
          {recent?.items.map((t) => (
            <button key={t.id} className="row" onClick={() => inbox(t.id)}>
              {t.subject}
              <small>#{fa(t.id)}</small>
            </button>
          ))}
        </>
      )}
      {policy.sections.includes("surveys") && !!finished?.items.length && (
        <details>
          <summary>ثبت نظر درباره پشتیبانی</summary>
          {finished.items.map((t) => (
            <button key={t.id} onClick={() => inbox(t.id)}>
              {t.subject}
            </button>
          ))}
        </details>
      )}
      {!!files.length && (
        <details>
          <summary>فایل‌های قابل دریافت</summary>
          {files.map((f) => (
            <a className="line" key={f.id} href={"/api/portal/files/" + f.id}>
              <Download />
              {f.title}
            </a>
          ))}
        </details>
      )}
      <div className="tag-list">
        {!!policy.complaint && (
          <button disabled={blocked} onClick={() => create("complaint")}>
            ثبت شکایت
          </button>
        )}
        {policy.purchase && (
          <button
            disabled={blocked}
            onClick={() => create("purchase", policy.purchase!)}
          >
            درخواست خرید
          </button>
        )}
      </div>
    </section>
  );
}

export function PortalSettings({
  run,
  categories,
}: {
  run: Run;
  categories: string[];
}) {
  const { data: brand } = useSWR<Branding>("branding", api);
  const { data } = useSWR<PortalHome>("portal", api);
  const { data: org } = useSWR<Organization>("organization", api);
  const { data: tags = [] } = useSWR<Tag[]>("tags", api);
  const { data: catalog } = useSWR<Catalog>("knowledge/catalog", api);
  const { mutate } = useSWRConfig();
  const [saved, mark] = useState("");
  const [tab, setTab] = useState("brand");
  if (!brand || !data || !org) return <p className="empty">در حال دریافت…</p>;
  const { policy } = data;
  const company = (required = false) => (
    <label>
      شرکت
      <select name="company" required={required}>
        <option value="">{required ? "انتخاب شرکت" : "همه شرکت‌ها"}</option>
        {org.companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
  const range = (
    <div className="row">
      <label>
        آغاز
        <JalaliDate name="starts" label="تاریخ آغاز" required />
      </label>
      <label>
        پایان
        <JalaliDate name="ends" label="تاریخ پایان" required />
      </label>
    </div>
  );
  const form = (
    kind: string,
    fields: ReactNode,
    build: (d: ReturnType<typeof values>, f: FormData) => object,
  ) => (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget,
          d = values(form),
          f = new FormData(form);
        mark("");
        run(async () => {
          if (
            ["contracts", "news"].includes(kind) &&
            (!d.starts || !d.ends || d.ends < d.starts)
          )
            throw Error("بازه زمانی معتبر وارد کنید");
          await api("portal/" + kind, await build(d, f));
          await Promise.all([mutate("portal"), mutate("branding")]);
          mark(kind);
        });
      }}
    >
      {fields}
      <button className="primary">ذخیره</button>
      {saved === kind && <small role="status">ذخیره شد</small>}
    </form>
  );
  const remove = (kind: string, id: number, title: string) => (
    <Confirm
      title="حذف از پرتال"
      description={title}
      action="حذف"
      onConfirm={() =>
        run(async () => {
          await api("portal/" + kind + "/" + id, undefined, "DELETE");
          await mutate("portal");
        })
      }
    />
  );
  return (
    <AdminShell
      lead="ظاهر سامانه و محتوای خانه مشتری را از بخش‌های همین صفحه تنظیم کنید."
      sections={[
        { id: "brand", label: "هویت و امکانات" },
        {
          id: "contracts",
          label: "قراردادها",
          count: fa(data.plans.length),
        },
        { id: "news", label: "اطلاعیه‌ها", count: fa(data.notices.length) },
        { id: "files", label: "کتابخانه فایل‌ها", count: fa(data.files.length) },
      ]}
      current={tab}
      onChange={setTab}
    >
      <AdminPanel
        id="brand"
        current={tab}
        title="هویت بصری و امکانات پرتال"
        lead="نام، رنگ و بخش‌های خانه مشتری را یکجا ذخیره کنید."
      >
        {form(
          "settings",
          <>
            <fieldset className="settings-group">
              <legend>هویت سامانه</legend>
              <div className="row">
                <label>
                  نام سامانه
                  <input name="name" required defaultValue={brand.name} />
                </label>
                <label>
                  رنگ اصلی
                  <input
                    name="color"
                    type="color"
                    defaultValue={brand.color || "#1c4e7a"}
                  />
                </label>
              </div>
              <label>
                عنوان ورود
                <input name="greeting" required defaultValue={brand.greeting} />
              </label>
              <div className="row">
                <label>
                  نشانی لوگو
                  <input
                    name="logo"
                    type="url"
                    dir="ltr"
                    defaultValue={brand.logo || ""}
                  />
                </label>
                <label>
                  نشانی نماد مرورگر
                  <input
                    name="icon"
                    type="url"
                    dir="ltr"
                    defaultValue={brand.icon || ""}
                  />
                </label>
              </div>
            </fieldset>
            <fieldset className="settings-group">
              <legend>بخش‌های خانه مشتری</legend>
              <div className="choice-grid">
                {Object.entries(labels).map(([k, v]) => (
                  <label key={k} className="check">
                    <input
                      type="checkbox"
                      name="sections"
                      value={k}
                      defaultChecked={policy.sections.includes(k)}
                    />
                    {v}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="settings-group">
              <legend>درخواست‌های ویژه</legend>
              <div className="field-grid">
                <label>
                  برچسب شکایت
                  <select
                    name="complaint"
                    defaultValue={Number(policy.complaint) || ""}
                  >
                    <option value="">غیرفعال</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  خدمت درخواست خرید
                  <select name="purchase" defaultValue={policy.purchase || ""}>
                    <option value="">غیرفعال</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  name="contracts"
                  defaultChecked={policy.contracts}
                />
                ثبت تیکت فقط با قرارداد معتبر
              </label>
            </fieldset>
          </>,
          (d, f) => ({
            ...d,
            logo: d.logo || null,
            icon: d.icon || null,
            sections: f.getAll("sections"),
            contracts: !!d.contracts,
            purchase: d.purchase || null,
            complaint: Number(d.complaint) || null,
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="contracts"
        current={tab}
        title="قراردادهای پشتیبانی"
        lead="بازه قرارداد را با تاریخ جلالی وارد کنید. سهمیه خالی یعنی نامحدود."
      >
        {!data.plans.length ? (
          <div className="note-empty">
            <p>قراردادی ثبت نشده</p>
            <small>شرکت و بازه را در فرم پایین مشخص کنید.</small>
          </div>
        ) : (
          <div className="record-list">
            {data.plans.map((p) => (
              <p key={p.id}>
                {org.companies.find((c) => c.id === p.company)?.name} ·{" "}
                {formatJalali(p.ends, true)} · {p.categories.join("، ")} ·{" "}
                {fa(p.used)} / {p.quota ? fa(p.quota) : "نامحدود"}
              </p>
            ))}
          </div>
        )}
        {form(
          "contracts",
          <>
            {company(true)}
            {range}
            <label>
              سهمیه اختیاری
              <input type="number" min={1} name="quota" />
            </label>
            <small>خدمات مجاز</small>
            <div className="choice-grid">
              {categories.map((c) => (
                <label key={c} className="check">
                  <input type="checkbox" name="categories" value={c} />
                  {c}
                </label>
              ))}
            </div>
          </>,
          (d, f) => ({
            ...d,
            company: Number(d.company),
            quota: Number(d.quota) || null,
            categories: f.getAll("categories"),
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="news"
        current={tab}
        title="اطلاعیه‌ها"
        lead="اطلاعیه در بازه جلالی روی پرتال دیده می‌شود."
      >
        {!data.notices.length ? (
          <div className="note-empty">
            <p>اطلاعیه‌ای نیست</p>
            <small>عنوان و متن را بنویسید و بازه نمایش را مشخص کنید.</small>
          </div>
        ) : (
          data.notices.map((n) => (
            <div key={n.id} className="row admin-record">
              {n.title}
              {remove("news", n.id, n.title)}
            </div>
          ))
        )}
        {form(
          "news",
          <>
            <label>
              عنوان
              <input name="title" required />
            </label>
            <label>
              متن
              <textarea name="body" required />
            </label>
            {company()}
            <label>
              پرتال
              <select name="portal">
                <option value="">همه</option>
                {catalog?.portals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {range}
          </>,
          (d) => ({
            ...d,
            company: Number(d.company) || null,
            portal: Number(d.portal) || null,
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="files"
        current={tab}
        title="کتابخانه فایل‌ها"
        lead="فایل تا ۲ مگابایت برای همه یا یک شرکت بارگذاری کنید."
      >
        {!data.files.length ? (
          <div className="note-empty">
            <p>فایلی بارگذاری نشده</p>
            <small>عنوان را بنویسید و فایل را انتخاب کنید.</small>
          </div>
        ) : (
          data.files.map((f) => (
            <div key={f.id} className="row admin-record">
              {f.title}
              {remove("files", f.id, f.title)}
            </div>
          ))
        )}
        {form(
          "files",
          <>
            {company()}
            <label>
              عنوان
              <input name="title" required />
            </label>
            <label>
              فایل تا ۲ مگابایت
              <input type="file" name="file" required />
            </label>
          </>,
          async (d, f) => {
            const file = f.get("file") as File;
            if (file.size > 2097152)
              throw Error("حداکثر حجم فایل ۲ مگابایت است");
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve(String(reader.result).split(",")[1]);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            return {
              title: d.title,
              company: Number(d.company) || null,
              filename: file.name,
              data,
            };
          },
        )}
      </AdminPanel>
    </AdminShell>
  );
}
