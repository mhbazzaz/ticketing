import { useState } from "react";
import useSWR from "swr";
import type {
  ControlPanel,
  AuditRow,
  User,
  Named,
  Organization,
  Tag,
  Issue,
} from "@desk/contracts";
import { api, Run, values, date, fa } from "./common";
import { JalaliDate } from "./jalali-date";
import { Confirm } from "./modal";
const opts = (list: Named[]) =>
  list.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name}
    </option>
  ));
const split = (v: string) =>
  v
    .trim()
    .split(/[\s,،]+/)
    .filter(Boolean);
export function Issues({ ticket, run }: { ticket: number; run: Run }) {
  const { data = [], mutate } = useSWR<Issue[]>("issues/" + ticket, api);
  return (
    <details>
      <summary>پیگیری فنی</summary>
      {data.map((i) => (
        <p key={i.id}>
          {i.url ? (
            <a href={i.url} target="_blank" rel="noreferrer">
              {i.title}
            </a>
          ) : (
            i.title + " · در صف"
          )}
        </p>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            d = values(form);
          run(async () => {
            await api("issues", {
              ticket,
              title: d.title,
              url: d.url || undefined,
            });
            form.reset();
            await mutate();
          });
        }}
      >
        <label>
          عنوان کار
          <input name="title" required />
        </label>
        <label>
          پیوند
          <input name="url" type="url" />
        </label>
        <button>ثبت کار</button>
      </form>
    </details>
  );
}
export function AuditLog({
  admin,
  plain,
}: {
  admin: boolean;
  plain?: boolean;
}) {
  const [query, set] = useState("");
  const { data = [] } = useSWR<AuditRow[]>(
    admin ? "audit?" + query : "login-history",
    api,
  );
  const body = (
    <>
      {admin && (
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
          <label>
            شناسه کاربر
            <input type="number" name="actor" />
          </label>
          <label>
            نام رویداد
            <input name="event" />
          </label>
          <JalaliDate name="day" label="تاریخ" />
          <button>فیلتر گزارش</button>
        </form>
      )}
      {!data.length ? (
        <div className="note-empty">
          <p>رویدادی یافت نشد</p>
          <small>فیلتر را عوض کنید یا بعداً دوباره بررسی کنید.</small>
        </div>
      ) : (
        data.map((r, i) => (
            <p key={i}>
              {date(r.created)} · {r.name} {r.actor && fa(r.actor)} ·{" "}
              <bdi>{r.event}</bdi> · {r.ip}
            </p>
          ))
      )}
    </>
  );
  if (plain) return <div className="admin-section">{body}</div>;
  return (
    <details>
      <summary>{admin ? "رویدادهای امنیتی" : "تاریخچه ورود"}</summary>
      {body}
    </details>
  );
}
function ControlBlock({
  panel,
  id,
  title,
  children,
}: {
  panel?: string;
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  if (panel) return panel === id ? <div className="admin-section">{children}</div> : null;
  return (
    <details>
      <summary>{title}</summary>
      {children}
    </details>
  );
}
export function Controls({
  run,
  rights,
  panel,
}: {
  run: Run;
  rights: Record<string, string>;
  panel?: string;
}) {
  const { data: c, mutate } = useSWR<ControlPanel>("control", api);
  const { data: branding } = useSWR<{ sso: boolean }>("branding", api);
  const { data: o, mutate: org } = useSWR<Organization>("organization", api);
  const { data: tags = [] } = useSWR<Tag[]>("tags", api);
  const [token, set] = useState(""),
    [who, pick] = useState(0);
  if (!c || !o) return <small>دریافت تنظیمات…</small>;
  const p = c.policy;
  const submit = (kind: string, data: unknown) =>
    run(async () => {
      const r = await api<{ token?: string }>("control/" + kind, data);
      if (r.token) set(r.token);
      await mutate();
      await org();
    });
  const name = (
    <label>
      نام
      <input name="name" required minLength={2} />
    </label>
  );
  const form = (
    kind: string,
    label: string,
    children: React.ReactNode,
    build: (d: Record<string, string>, f: FormData) => unknown,
    key?: string | number,
  ) => (
    <form
      key={key}
      className="stack control-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit(
          kind,
          build(values(e.currentTarget), new FormData(e.currentTarget)),
        );
      }}
    >
      {children}
      <button>{label}</button>
    </form>
  );
  const a = c.rules.find((r) => r.person === who);
  return (
    <>
      <ControlBlock panel={panel} id="policy" title="سیاست امنیتی">
        {!panel && (
          <p className="section-lead">
            طول رمز، نشست و محدودیت ورود را یکجا ذخیره کنید.
          </p>
        )}
        {form(
          "policy",
          "ذخیره سیاست",
          <>
            {(
              [
                "minimum",
                "expiry",
                "sessions",
                "attempts",
                "retention",
              ] as const
            ).map((k, i) => (
              <label key={k}>
                {
                  [
                    "حداقل طول رمز",
                    "انقضا (روز، صفر غیرفعال)",
                    "تعداد نشست (صفر نامحدود)",
                    "خطا تا قفل ۱۵ دقیقه‌ای",
                    "نگهداری گزارش (روز)",
                  ][i]
                }
                <input
                  name={k}
                  type="number"
                  min={0}
                  required
                  defaultValue={p[k]}
                />
              </label>
            ))}
            {(["ips", "extensions", "mime"] as const).map((k, i) => (
              <label key={k}>
                {
                  [
                    "نشانی‌های مجاز کارکنان",
                    "پسوندهای مجاز",
                    "نوع‌های مجاز MIME",
                  ][i]
                }
                <input dir="ltr" name={k} defaultValue={p[k].join(",")} />
              </label>
            ))}
            <label className="check">
              <input
                name="complex"
                type="checkbox"
                defaultChecked={p.complex}
              />
              حرف، رقم و نشانه
            </label>
            <label className="check">
              <input
                name="directory"
                type="checkbox"
                defaultChecked={p.directory}
              />
              ورود سازمانی LDAP
            </label>
          </>,
          (d) => ({
            minimum: +d.minimum,
            expiry: +d.expiry,
            attempts: +d.attempts,
            sessions: +d.sessions,
            retention: +d.retention,
            complex: !!d.complex,
            directory: !!d.directory,
            ips: split(d.ips),
            extensions: split(d.extensions),
            mime: split(d.mime),
          }),
        )}
        {branding?.sso && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              run(async () => {
                await api("sso/link", {
                  person: +d.person,
                  subject: d.subject || null,
                });
              });
            }}
          >
            <label>
              کارشناس
              <select name="person">
                {c.rules
                  .filter((v) => v.role === "agent")
                  .map((x) => (
                    <option key={x.person} value={x.person}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              شناسه کاربر OIDC (خالی برای قطع اتصال)
              <input name="subject" dir="ltr" />
            </label>
            <button>ذخیره اتصال سازمانی</button>
          </form>
        )}
        <button onClick={() => submit("sync", {})}>
          همگام‌سازی کاربران LDAP
        </button>
      </ControlBlock>
      <ControlBlock panel={panel} id="org" title="چارت سازمانی و نقش‌ها">
        {c.units.map((t) => (
          <p key={t.id}>
            {c.units.find((x) => x.id === t.parent)?.name} / {t.name} ·{" "}
            {c.rules.find((x) => x.person === t.manager)?.name}
          </p>
        ))}
        {form(
          "unit",
          "ایجاد واحد",
          <>
            {name}
            <select name="parent" aria-label="واحد بالادست">
              <option value="">ریشه</option>
              {opts(c.units)}
            </select>
            <label>
              مدیر
              <select name="manager">
                {c.rules
                  .filter((x) => x.role !== "customer")
                  .map((r) => (
                    <option key={r.person} value={r.person}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </label>
          </>,
          (d) => ({
            name: d.name,
            parent: +d.parent || null,
            manager: +d.manager,
          }),
        )}
        {c.roles.map((r) => (
          <p key={r.id}>
            {r.name} · {r.permissions.map((v) => rights[v]).join("، ")}
          </p>
        ))}
        {form(
          "role",
          "ذخیره نقش",
          <>
            {name}
            <div className="perm-grid">
              {Object.entries(rights).map(([v, label]) => (
                <label className="check" key={v}>
                  <input type="checkbox" name="permissions" value={v} />
                  {label}
                </label>
              ))}
            </div>
          </>,
          (d, f) => ({ name: d.name, permissions: f.getAll("permissions") }),
        )}
      </ControlBlock>
      <ControlBlock panel={panel} id="scope" title="دامنه دسترسی کاربران و شرکت‌ها">
        <label>
          کاربر
          <select value={who} onChange={(e) => pick(+e.target.value)}>
            <option value="">انتخاب</option>
            {c.rules
              .filter((r) => r.role !== "admin")
              .map((r) => (
                <option key={r.person} value={r.person}>
                  {r.name} · {fa(r.person)}
                </option>
              ))}
          </select>
        </label>
        {a &&
          form(
            "scope",
            "ذخیره محدوده",
            <>
              <label>
                واحد
                <select defaultValue={a.unit ?? ""} name="unit">
                  <option value="">ندارد</option>
                  {opts(c.units)}
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={a.active}
                />
                حساب فعال
              </label>
              {a.role === "agent" && (
                <>
                  <label>
                    نقش
                    <select name="profile" defaultValue={a.profile ?? ""}>
                      <option value="">مجوزهای فعلی</option>
                      {opts(c.roles)}
                    </select>
                  </label>
                  <label>
                    شرکت‌ها (خالی یعنی همه)
                    <select
                      multiple
                      name="companies"
                      defaultValue={a.companies?.map(String) ?? []}
                    >
                      {opts(o.companies)}
                    </select>
                  </label>
                  <label>
                    تیم‌های مجاز
                    <select
                      name="teams"
                      defaultValue={a.teams?.map(String) ?? []}
                      multiple
                    >
                      {opts(o.teams)}
                    </select>
                  </label>
                  <label>
                    <input
                      name="personal"
                      type="checkbox"
                      defaultChecked={a.personal}
                    />
                    محدود به ارجاع و دنبال‌کردن در صورت نبود تیم
                  </label>
                  <label>
                    <input
                      name="managed"
                      type="checkbox"
                      defaultChecked={a.managed}
                    />
                    دسترسی به واحد زیر نظر
                  </label>
                </>
              )}
            </>,
            (d, f) => ({
              person: who,
              unit: +d.unit || null,
              active: !!d.active,
              profile: +d.profile || null,
              companies: f.getAll("companies").map(Number),
              teams: f.getAll("teams").map(Number),
              personal: !!d.personal,
              managed: !!d.managed,
            }),
            who,
          )}
        {a?.role === "agent" &&
          form(
            "skills",
            "ثبت مهارت",
            <label>
              برچسب‌های تخصصی
              <select
                multiple
                name="tags"
                defaultValue={c.tags
                  .filter((t) => t.person === who)
                  .map((t) => String(t.tag))}
              >
                {opts(tags)}
              </select>
            </label>,
            (_, f) => ({ person: who, tags: f.getAll("tags").map(Number) }),
            "skill" + who,
          )}
        {o.companies.map((x) =>
          form(
            "company",
            "ذخیره شرکت",
            <>
              <b>{x.name}</b>
              <label>
                دامنه‌ها
                <input name="domains" defaultValue={x.domains?.join(",")} />
              </label>
              <label>
                خدمات مجاز با ویرگول
                <input name="services" defaultValue={x.services?.join(",")} />
              </label>
            </>,
            (d) => ({
              id: x.id,
              domains: split(d.domains),
              services: d.services
                .split(/[,،]/)
                .map((s) => s.trim())
                .filter(Boolean),
            }),
            x.id,
          ),
        )}
      </ControlBlock>
      <ControlBlock panel={panel} id="keys" title="کلیدهای وب‌سرویس و وب‌هوک">
        <a href="/api/openapi.json">سند OpenAPI</a>
        {form(
          "key",
          "صدور کلید",
          <>
            {name}
            <div className="perm-grid">
              {Object.entries({
                tickets: "تیکت‌ها",
                messages: "پیام‌های عمومی",
                customers: "مشتریان",
                companies: "شرکت‌ها",
                articles: "مقالات",
                reports: "گزارش‌ها",
              }).map(([v, t]) => (
                <label className="check" key={v}>
                  <input name="scopes" type="checkbox" value={v} />
                  {t}
                </label>
              ))}
            </div>
          </>,
          (d, f) => ({ name: d.name, scopes: f.getAll("scopes") }),
        )}
        {token && (
          <label>
            فقط یک بار نمایش داده می‌شود
            <input dir="ltr" readOnly value={token} onBlur={() => set("")} />
          </label>
        )}
        {c.keys.map((k) => (
          <div key={k.id} className="row">
            {k.name} · {k.last_used ? date(k.last_used) : "استفاده نشده"}
            {k.revoked ? (
              "لغوشده"
            ) : (
              <Confirm
                title="لغو کلید"
                action="لغو کلید"
                description={k.name}
                onConfirm={() => submit("revoke", { id: k.id })}
              />
            )}
          </div>
        ))}
        {form(
          "hook",
          "ثبت وب‌هوک",
          <>
            {name}
            <label>
              نشانی HTTPS
              <input required name="url" type="url" dir="ltr" />
            </label>
            <label>
              شناسه راز در محیط
              <input name="alias" required dir="ltr" />
            </label>
            <div className="perm-grid">
              {Object.entries({
                created: "ایجاد",
                updated: "تغییر",
                reply: "پیام",
                survey: "نظرسنجی",
                breach: "نقض مهلت",
              }).map(([v, t]) => (
                <label className="check" key={v}>
                  <input name="events" type="checkbox" value={v} />
                  {t}
                </label>
              ))}
            </div>
          </>,
          (d, f) => ({ ...d, events: f.getAll("events"), enabled: true }),
        )}
        {c.hooks.map((h) => (
          <p key={h.id}>
            {h.name} · {h.url}{" "}
            {h.enabled ? (
              <button onClick={() => submit("disable", { id: h.id })}>
                غیرفعال‌سازی
              </button>
            ) : (
              "غیرفعال"
            )}
          </p>
        ))}
      </ControlBlock>
    </>
  );
}
