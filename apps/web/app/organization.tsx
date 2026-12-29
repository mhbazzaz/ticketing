import { useState, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { Organization, Tag, IntakeField, Named } from "@desk/contracts";
import { api, fa } from "./common";
import { Confirm } from "./modal";
import type { Props } from "./thread";
import {
  Tags,
  CalendarDays,
  Building2,
  Users,
  ListChecks,
  Network,
} from "lucide-react";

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
    <section className="workspace stack settings structure">
      <details open>
        <summary>
          <Tags />
          برچسب‌ها <small>{fa(tags.length)}</small>
        </summary>
        {tags.map((t) => (
          <div className="row" key={t.id}>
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
        ))}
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
      </details>
      <details>
        <summary>
          <ListChecks />
          فیلدهای درخواست <small>{fa(fields.length)}</small>
        </summary>
        {fields.map((f) => (
          <p key={f.category + f.id}>
            {f.category} · {f.name} {f.staff_only ? "· داخلی" : ""}
          </p>
        ))}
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
              <input
                name="preset"
                placeholder="چندانتخابی به صورت آرایه JSON"
              />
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
      </details>
      <details>
        <summary>
          <Building2 />
          شرکت‌ها <small>{fa(data.companies.length)}</small>
        </summary>
        <p>{data.companies.map((c) => c.name).join("، ")}</p>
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
      </details>
      <details>
        <summary>
          <CalendarDays />
          شیفت‌های کاری <small>{fa(data.shifts.length)}</small>
        </summary>
        {data.shifts.map((s) => (
          <p key={s.id}>
            {s.name} · {s.zone} ·{" "}
            {Object.entries(s.week)
              .map(([k, v]) => days[+k] + " " + faTime(v))
              .join("، ")}
          </p>
        ))}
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
      </details>
      <details>
        <summary>
          <Users />
          تیم‌ها <small>{fa(data.teams.length)}</small>
        </summary>
        {data.teams.map((t) => (
          <p key={t.id}>
            {t.name} ·{" "}
            {people
              .filter((p) => t.members.includes(p.id))
              .map((p) => p.name)
              .join("، ")}
          </p>
        ))}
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
            {people.map((p) => (
              <label className="check" key={p.id}>
                <input type="checkbox" name="member" value={p.id} />
                {p.name}
              </label>
            ))}
          </>,
          (d) => ({
            name: d.get("name"),
            shift: Number(d.get("shift")) || null,
            lead: Number(d.get("lead")) || null,
            members: d.getAll("member").map(Number),
          }),
        )}
      </details>
      <details>
        <summary>
          <Network />
          تیم و شیفت خدمات
        </summary>
        {data.routes.map((r) => (
          <p key={r.category}>
            {r.category} ·{" "}
            {data.teams.find((t) => t.id === r.team)?.name || "بدون تیم"} ·{" "}
            {data.shifts.find((s) => s.id === r.shift)?.name || "پیش‌فرض"}
          </p>
        ))}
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
      </details>
    </section>
  );
}
function faTime(pair: string[]) {
  return pair.join(" تا ").replace(/\d/g, (c) => fa(+c));
}
