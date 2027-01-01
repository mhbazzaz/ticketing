import { useState, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { Organization, Tag, IntakeField, Named } from "@desk/contracts";
import { api, fa } from "./common";
import { Confirm } from "./modal";
import type { Props } from "./thread";
import { AdminPanel, AdminShell } from "./admin-shell";

const days = [
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
  "شنبه",
];
function options(rows: Named[]) {
  return rows.map((r) => (
    <option key={r.id} value={r.id}>
      {r.name}
    </option>
  ));
}
export function Structure({ people, categories, run }: Props) {
  const { data, error, mutate } = useSWR<Organization>("organization", api);
  const { mutate: refresh } = useSWRConfig();
  const { data: tags = [] } = useSWR<Tag[]>("tags", api);
  const { data: fields = [] } = useSWR<IntakeField[]>("fields", api);
  const [edit, setEdit] = useState<Tag>();
  const [type, setType] = useState("text");
  const [saved, setSaved] = useState("");
  const [tab, setTab] = useState("tags");
  if (!data)
    return (
      <p className="empty">
        {error ? "دریافت اطلاعات ناموفق بود" : "در حال دریافت…"}
      </p>
    );
  const name = (
    <label>
      نام
      <input required name="name" minLength={2} maxLength={180} />
    </label>
  );
  const category = (
    <label>
      خدمت
      <select name="category" required>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </label>
  );
  const shifts = (
    <label>
      شیفت
      <select name="shift">
        <option value="">پیش‌فرض</option>
        {options(data.shifts)}
      </select>
    </label>
  );
  const form = (
    kind: string,
    children: ReactNode,
    build: (d: FormData) => object,
  ) => (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const el = e.currentTarget,
          d = new FormData(el);
        setSaved("");
        run(async () => {
          await api("organization/" + kind, build(d));
          await mutate();
          if (kind === "tags" || kind === "fields") await refresh(kind);
          if (kind === "tags") setEdit(undefined);
          if (kind === "fields") setType("text");
          el.reset();
          setSaved(kind);
        });
      }}
    >
      {children}
      <div className="line">
        <button className="primary">ذخیره</button>
        {saved === kind && <small role="status">ذخیره شد</small>}
      </div>
    </form>
  );
  return (
    <AdminShell
      lead="برچسب، فیلد درخواست، شرکت، شیفت و تیم را جداگانه مدیریت کنید."
      sections={[
        { id: "tags", label: "برچسب‌ها", count: fa(tags.length) },
        { id: "fields", label: "فیلدهای درخواست", count: fa(fields.length) },
        { id: "companies", label: "شرکت‌ها", count: fa(data.companies.length) },
        { id: "shifts", label: "شیفت‌های کاری", count: fa(data.shifts.length) },
        { id: "teams", label: "تیم‌ها", count: fa(data.teams.length) },
        { id: "routes", label: "تیم و شیفت خدمات" },
      ]}
      current={tab}
      onChange={setTab}
    >
      <AdminPanel
        id="tags"
        current={tab}
        title="برچسب‌ها"
        lead="برچسب روی تیکت دیده می‌شود. رنگ را کنار نام انتخاب کنید."
      >
        {!tags.length ? (
          <div className="note-empty">
            <p>برچسبی نیست</p>
            <small>اولین برچسب را از فرم پایین بسازید.</small>
          </div>
        ) : (
          tags.map((t) => (
            <div className="row admin-record" key={t.id}>
              <span className="tag">
                <i style={{ background: t.color }} />
                {t.name}
              </span>
              <button onClick={() => setEdit(t)}>ویرایش</button>
              <Confirm
                title="حذف برچسب"
                description="برچسب از همه تیکت‌ها حذف می‌شود."
                action="حذف"
                onConfirm={() =>
                  run(async () => {
                    await api("tags/" + t.id, undefined, "DELETE");
                    setEdit(undefined);
                    await refresh("tags");
                    await refresh(
                      (k) => typeof k === "string" && k.startsWith("tickets/"),
                    );
                  })
                }
              />
            </div>
          ))
        )}
        {form(
          "tags",
          <div key={edit?.id ?? 0} className="row">
            <label>
              نام برچسب
              <input
                name="name"
                required
                minLength={2}
                defaultValue={edit?.name}
              />
            </label>
            <label>
              رنگ
              <input
                type="color"
                name="color"
                defaultValue={edit?.color ?? "#26867a"}
              />
            </label>
            {edit && (
              <button type="button" onClick={() => setEdit(undefined)}>
                انصراف
              </button>
            )}
          </div>,
          (d) => ({ ...Object.fromEntries(d), id: edit?.id }),
        )}
      </AdminPanel>
      <AdminPanel
        id="fields"
        current={tab}
        title="فیلدهای درخواست"
        lead="فیلد تازه به فرم خدمت اضافه می‌شود. شرط نمایش را فقط در صورت نیاز پر کنید."
      >
        {!fields.length ? (
          <div className="note-empty">
            <p>فیلدی تعریف نشده</p>
            <small>خدمت را انتخاب کنید و اولین فیلد را بسازید.</small>
          </div>
        ) : (
          <div className="record-list">
            {fields.map((f) => (
              <p key={f.category + f.id}>
                {f.category} · {f.name} {f.staff_only ? "· داخلی" : ""}
              </p>
            ))}
          </div>
        )}
        {form(
          "fields",
          <>
            <div className="row">
              {category}
              {name}
              <label>
                نوع فیلد
                <select
                  name="kind"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  <option value="text">متن</option>
                  <option value="textarea">متن بلند</option>
                  <option value="number">عدد</option>
                  <option value="select">گزینه‌ای</option>
                  <option value="multi">چندانتخابی</option>
                  <option value="date">تاریخ</option>
                  <option value="checkbox">تأیید</option>
                  <option value="file">پرونده</option>
                </select>
              </label>
            </div>
            {["multi", "select"].includes(type) && (
              <label>
                گزینه‌ها، هر مورد در یک سطر
                <textarea name="options" required />
              </label>
            )}
            <label>
              مقدار پیش‌فرض
              <input name="preset" />
              <small>
                برای چندانتخابی، مقدار را به شکل ["گزینه"] بنویسید.
              </small>
            </label>
            <div className="row">
              <label>
                خدمات دیگر
                <select multiple name="share">
                  {categories.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {["viewers", "editors"].map((k) => (
                <label key={k}>
                  {k === "viewers" ? "مشاهده" : "ویرایش"} · خالی یعنی همه
                  <select multiple name={k}>
                    <option value="customer">مشتری</option>
                    <option value="agent">کارشناس</option>
                    <option value="admin">مدیر</option>
                  </select>
                </label>
              ))}
            </div>
            <div className="row">
              <label>
                شرط بر اساس
                <select name="depends" aria-label="فیلد شرط">
                  <option value="">بدون شرط</option>
                  {fields.map((f) => (
                    <option key={f.category + f.id} value={f.id}>
                      {f.category} · {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                برابر با
                <input name="expected" />
              </label>
              <label>
                نتیجه
                <select name="effect">
                  <option value="show">نمایش</option>
                  <option value="hide">پنهان</option>
                  <option value="require">الزام</option>
                </select>
              </label>
            </div>
            <label>
              راهنما
              <input name="hint" maxLength={300} />
            </label>
            <div className="row">
              <label className="check">
                <input type="checkbox" name="required" />
                الزامی
              </label>
              <label className="check">
                <input type="checkbox" name="staff_only" />
                فقط کارکنان
              </label>
            </div>
          </>,
          (d) => ({
            ...Object.fromEntries(d),
            logic: d.get("depends")
              ? {
                  field: Number(d.get("depends")),
                  value: d.get("expected"),
                  action: d.get("effect"),
                }
              : undefined,
            share: d.getAll("share"),
            editors: d.getAll("editors"),
            viewers: d.getAll("viewers"),
            required: d.has("required"),
            staff_only: d.has("staff_only"),
            options: String(d.get("options") || "")
              .split("\n")
              .filter(Boolean),
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="companies"
        current={tab}
        title="شرکت‌ها"
        lead="شرکت تازه بسازید یا مشتری را به شرکت دیگری منتقل کنید."
      >
        {!data.companies.length ? (
          <div className="note-empty">
            <p>شرکتی ثبت نشده</p>
            <small>نام شرکت را در فرم پایین وارد کنید.</small>
          </div>
        ) : (
          <div className="record-list">
            {data.companies.map((c) => (
              <p key={c.id}>{c.name}</p>
            ))}
          </div>
        )}
        {form("companies", name, (d) => Object.fromEntries(d))}
        {!!data.customers.length &&
          form(
            "customer",
            <div className="row">
              <label>
                مشتری
                <select name="id">
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ·{" "}
                      {data.companies.find((a) => a.id === c.company)?.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                انتقال به شرکت
                <select name="company">{options(data.companies)}</select>
              </label>
            </div>,
            (d) => ({
              id: Number(d.get("id")),
              company: Number(d.get("company")),
            }),
          )}
      </AdminPanel>
      <AdminPanel
        id="shifts"
        current={tab}
        title="شیفت‌های کاری"
        lead="برای تغییر شیفت، نام همان شیفت را وارد کنید. حداقل یک روز کاری لازم است."
      >
        {!data.shifts.length ? (
          <div className="note-empty">
            <p>شیفتی ثبت نشده</p>
            <small>روزها و ساعت کار را در فرم پایین مشخص کنید.</small>
          </div>
        ) : (
          <div className="record-list">
            {data.shifts.map((s) => (
              <p key={s.id}>
                {s.name} · {s.zone} ·{" "}
                {Object.entries(s.week)
                  .map(([k, v]) => days[+k] + " " + faTime(v))
                  .join("، ")}
              </p>
            ))}
          </div>
        )}
        {form(
          "shifts",
          <>
            <small>
              برای تغییر شیفت، نام همان شیفت را وارد کنید. حداقل یک روز با یک
              ساعت کار انتخاب کنید.
            </small>
            <div className="row">
              {name}
              <label>
                منطقه زمانی
                <input
                  dir="ltr"
                  name="zone"
                  defaultValue="Asia/Tehran"
                  required
                />
              </label>
            </div>
            {[6, 0, 1, 2, 3, 4, 5].map((i) => (
              <div className="weekday" key={i}>
                <label className="check">
                  <input
                    type="checkbox"
                    name={"d" + i}
                    defaultChecked={i !== 4 && i !== 5}
                  />
                  {days[i]}
                </label>
                <input
                  aria-label={"شروع " + days[i]}
                  type="time"
                  name={"a" + i}
                  required
                  defaultValue="09:00"
                />
                <input
                  aria-label={"پایان " + days[i]}
                  type="time"
                  name={"b" + i}
                  required
                  defaultValue="17:00"
                />
              </div>
            ))}
          </>,
          (d) => ({
            name: d.get("name"),
            zone: d.get("zone"),
            week: Object.fromEntries(
              days.flatMap((_, i) =>
                d.has("d" + i) ? [[i, [d.get("a" + i), d.get("b" + i)]]] : [],
              ),
            ),
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="teams"
        current={tab}
        title="تیم‌ها"
        lead="ذخیره با نام موجود، اعضا و تنظیمات آن تیم را جایگزین می‌کند."
      >
        {!data.teams.length ? (
          <div className="note-empty">
            <p>تیمی ثبت نشده</p>
            <small>اعضا را انتخاب کنید و تیم را ذخیره کنید.</small>
          </div>
        ) : (
          <div className="record-list">
            {data.teams.map((t) => (
              <p key={t.id}>
                {t.name} ·{" "}
                {people
                  .filter((p) => t.members.includes(p.id))
                  .map((p) => p.name)
                  .join("، ")}
              </p>
            ))}
          </div>
        )}
        {form(
          "teams",
          <>
            <small>
              ذخیره با نام موجود، اعضا و تنظیمات آن تیم را جایگزین می‌کند.
            </small>
            <div className="row">
              {name}
              {shifts}
              <label>
                سرپرست
                <select name="lead">
                  <option value="">بدون سرپرست</option>
                  {options(people)}
                </select>
              </label>
            </div>
            <div className="member-grid">
              {people.map((p) => (
                <label className="check" key={p.id}>
                  <input type="checkbox" name="member" value={p.id} />
                  {p.name}
                </label>
              ))}
            </div>
          </>,
          (d) => ({
            name: d.get("name"),
            shift: Number(d.get("shift")) || null,
            lead: Number(d.get("lead")) || null,
            members: d.getAll("member").map(Number),
          }),
        )}
      </AdminPanel>
      <AdminPanel
        id="routes"
        current={tab}
        title="تیم و شیفت خدمات"
        lead="اولویت محاسبه مهلت با شیفت خدمت، سپس تیم و در آخر تقویم پیش‌فرض است."
      >
        {!data.routes.length ? (
          <div className="note-empty">
            <p>مسیری ثبت نشده</p>
            <small>برای هر خدمت تیم و شیفت را مشخص کنید.</small>
          </div>
        ) : (
          <div className="record-list">
            {data.routes.map((r) => (
              <p key={r.category}>
                {r.category} ·{" "}
                {data.teams.find((t) => t.id === r.team)?.name || "بدون تیم"} ·{" "}
                {data.shifts.find((s) => s.id === r.shift)?.name || "پیش‌فرض"}
              </p>
            ))}
          </div>
        )}
        {form(
          "routes",
          <>
            <small>
              اولویت محاسبه مهلت با شیفت خدمت، سپس تیم و در آخر تقویم پیش‌فرض
              است.
            </small>
            <div className="row">
              {category}
              <label>
                تیم
                <select name="team">
                  <option value="">بدون تیم</option>
                  {options(data.teams)}
                </select>
              </label>
              {shifts}
            </div>
          </>,
          (d) => ({
            category: d.get("category"),
            team: Number(d.get("team")) || null,
            shift: Number(d.get("shift")) || null,
          }),
        )}
      </AdminPanel>
    </AdminShell>
  );
}
function faTime(pair: string[]) {
  return pair.join(" تا ").replace(/\d/g, (c) => fa(+c));
}
