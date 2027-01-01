import { useState } from "react";
import useSWR from "swr";
import type {
  EngineConfig,
  User,
  IntakeField,
  Macro,
  Organization,
  Tag,
  Named,
  ApprovalStep,
} from "@desk/contracts";
import {
  api,
  fa,
  Run,
  values,
  priorities,
  status,
  channels,
  Options,
} from "./common";
import { Confirm } from "./modal";
import { eligible } from "./ticket-tools";

const events: Record<string, string> = {
  created: "ثبت تیکت",
  updated: "ویرایش",
  reply: "پاسخ",
  status: "تغییر وضعیت",
  assigned: "ارجاع",
  breach: "پایان مهلت",
  approval: "تصمیم نهایی",
  survey: "ثبت نظرسنجی",
  chat: "آغاز گفتگو",
};
const numbered = [
  "team",
  "agent",
  "company",
  "tag",
  "field",
  "person",
  "hours",
  "watcher",
  "notify",
  "notifyTeam",
  "macro",
  "webhook",
  "escalate",
];
function group(d: Record<string, string>, prefix: string) {
  const obj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(d))
    if (key.startsWith(prefix) && value) {
      const name = key.slice(prefix.length);
      obj[name] = numbered.includes(name)
        ? Number(value)
        : name === "business"
          ? value === "true"
          : value;
    }
  return obj;
}
function opts(rows: Named[] = []) {
  return Object.fromEntries(rows.map((r) => [String(r.id), r.name]));
}
function field(
  name: string,
  label: string,
  items: Record<string, string>,
  required = false,
) {
  return (
    <label>
      {label}
      <select name={name} required={required}>
        <option value="">انتخاب کنید</option>
        <Options map={items} />
      </select>
    </label>
  );
}
export function Rules({
  people,
  categories,
  run,
}: {
  people: User[];
  categories: string[];
  run: Run;
}) {
  const { data, mutate } = useSWR<EngineConfig>("engine", api);
  const { data: org } = useSWR<Organization>("organization", api);
  const { data: tags } = useSWR<Tag[]>("tags", api);
  const { data: macros = [] } = useSWR<Macro[]>("macros", api);
  const { data: fields = [] } = useSWR<IntakeField[]>("fields", api);
  const [count, steps] = useState(1),
    [event, set] = useState("created");
  const staff = people.filter(eligible),
    persons = opts(staff),
    teams = opts(org?.teams),
    services = Object.fromEntries(categories.map((c) => [c, c]));
  const approvers = Object.fromEntries([
    ...staff
      .filter((p) => p.role === "admin" || p.permissions?.includes("approve"))
      .map((p) => ["user:" + p.id, p.name]),
    ...(org?.teams || []).map((t) => ["team:" + t.id, "تیم " + t.name]),
    ["role:admin", "مدیر سیستم"],
    ["role:agent", "کارشناس دارای مجوز تأیید"],
  ]);
  function action(path: string, d?: object) {
    run(async () => {
      await api("engine/" + path, d, d ? "POST" : "DELETE");
      await mutate();
    });
  }
  const ff = Object.fromEntries(
    fields.map((f) => [String(f.id), f.category + " · " + f.name]),
  );
  return (
    <>
      <details>
        <summary>مهارت‌های کارشناسان</summary>
        {data?.skills.map((s) => (
          <div key={s.category + "-" + s.person} className="row">
            {persons[s.person]} · {s.category}
            <Confirm
              action="حذف"
              title="حذف مهارت"
              description={s.category}
              onConfirm={() => action("skills", { ...s, enabled: false })}
            />
          </div>
        ))}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            action("skills", {
              person: +d.person,
              category: d.category,
              enabled: true,
            });
          }}
        >
          {field("person", "کارشناس", persons, true)}
          {field("category", "مهارت", services, true)}
          <button>ثبت</button>
        </form>
      </details>
      <details>
        <summary>قوانین پیشرفته · {fa(data?.rules.length ?? 0)}</summary>
        <div className="rule-list">
          {data?.rules.map((r) => (
            <article className="rule-card" key={r.id}>
              <div>
                <b>
                  {fa(r.position)} · {r.name}
                </b>
                <small>
                  {events[r.event]} · {r.category || "همه"} ·{" "}
                  {r.enabled ? "فعال" : "متوقف"}
                </small>
              </div>
              <div className="row">
                <button
                  type="button"
                  onClick={() =>
                    action(r.id + "/enabled", { enabled: !r.enabled })
                  }
                >
                  {r.enabled ? "توقف" : "فعال‌سازی"}
                </button>
                <Confirm
                  title="حذف قانون"
                  description={r.name}
                  action="حذف"
                  onConfirm={() => action(String(r.id))}
                />
              </div>
            </article>
          ))}
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const el = e.currentTarget,
              d = values(el);
            const conditions = group(d, "if_"),
              actions = group(d, "do_");
            const approvers = new FormData(el).getAll("step").filter(Boolean);
            if (approvers.length)
              Object.assign(actions, {
                approvers,
                pause: !!d.pause,
                parallel: !!d.parallel,
              });
            run(async () => {
              if (!Object.keys(actions).length)
                throw Error("یک اقدام انتخاب کنید");
              await api("engine", {
                name: d.name,
                event,
                position: +d.position,
                stop: !!d.stop,
                enabled: !!d.enabled,
                category: d.service || null,
                conditions,
                actions,
              });
              await mutate();
              el.reset();
              steps(1);
              set("created");
            });
          }}
        >
          <fieldset className="settings-group">
            <legend>شناسه قانون</legend>
            <div className="field-grid">
              <label>
                نام قانون
                <input required minLength={2} name="name" />
              </label>
              <label>
                ترتیب
                <input
                  type="number"
                  name="position"
                  min={0}
                  max={10000}
                  defaultValue={10}
                  required
                />
              </label>
              <label>
                رویداد
                <select value={event} onChange={(e) => set(e.target.value)}>
                  <Options map={events} />
                </select>
              </label>
            </div>
            <div className="choice-grid">
              <label className="check">
                <input type="checkbox" name="enabled" defaultChecked />
                فعال
              </label>
              <label className="check">
                <input type="checkbox" name="stop" />
                توقف بعد از اجرا
              </label>
            </div>
          </fieldset>
          <fieldset className="settings-group">
            <legend>شرط‌ها</legend>
            <p>فقط شرط‌هایی که پر شوند بررسی می‌شوند.</p>
            <div className="field-grid">
              {field("service", "خدمت", services)}
              {field("if_priority", "اولویت", priorities)}
              {field("if_status", "وضعیت", status)}
              {field("if_channel", "کانال", {
                ...channels,
                sms: "پیامک",
                whatsapp: "واتس‌اپ",
              })}
              {field("if_company", "شرکت", opts(org?.companies))}
              {field("if_team", "تیم", teams)}
              {field("if_tag", "برچسب", opts(tags))}
              {field("if_business", "زمان", {
                true: "ساعت کاری",
                false: "خارج از ساعت کاری",
              })}
              {field("if_type", "نوع مشتری", {
                provider: "از کانال خارجی",
                customer: "حساب داخلی",
              })}
              {field("if_field", "فیلد", ff)}
              <label>
                مقدار شرط
                <input name="if_answer" />
              </label>
            </div>
          </fieldset>
          <fieldset className="settings-group">
            <legend>اقدامات</legend>
            <p>برای روش ثابت، کارشناس و برای توزیع کار، تیم را تعیین کنید.</p>
            <div className="field-grid">
              {field("do_strategy", "روش ارجاع", {
                fixed: "ثابت",
                round_robin: "نوبتی",
                least_open: "کمترین بار کاری",
                skill: "مهارت",
              })}
              {field("do_team", "تیم مقصد", teams)}
              {field("do_agent", "کارشناس ثابت", persons)}
              {field("do_status", "وضعیت جدید", status)}
              {field("do_priority", "اولویت جدید", priorities)}
              {field("do_tag", "افزودن برچسب", opts(tags))}
              {field("do_notify", "اعلان به", persons)}
              {field("do_notifyTeam", "اعلان به تیم", teams)}
              {field("do_watcher", "دنبال‌کننده", persons)}
              {field("do_escalate", "مسئول پیگیری", persons)}
              {field("do_webhook", "وب‌هوک", opts(data?.hooks ?? []))}
              {field("do_field", "تغییر فیلد", ff)}
              <label>
                مقدار جدید
                <input name="do_answer" />
              </label>
              <label>
                عنوان وظیفه
                <input name="do_task" />
              </label>
              {field("do_person", "مسئول وظیفه", persons)}
              <label>
                مهلت به ساعت
                <input type="number" min={1} name="do_hours" />
              </label>
              {["created", "chat"].includes(event) &&
                field(
                  "do_macro",
                  "پاسخ اولیه",
                  Object.fromEntries(
                    macros.filter((m) => m.active).map((m) => [m.id, m.title]),
                  ),
                )}
            </div>
          </fieldset>
          <fieldset className="settings-group">
            <legend>مراحل تأیید</legend>
            <div className="field-grid">
              {Array.from({ length: count }, (_, i) => (
                <div key={i}>
                  {field("step", "مرحله " + fa(i + 1), approvers)}
                </div>
              ))}
            </div>
            <div className="choice-grid">
              <button
                type="button"
                disabled={count >= 20}
                onClick={() => steps(count + 1)}
              >
                مرحله بعدی
              </button>
              <label className="check">
                <input type="checkbox" name="parallel" />
                تأیید موازی
              </label>
              <label className="check">
                <input type="checkbox" name="pause" />
                توقف مهلت تا تصمیم
              </label>
            </div>
          </fieldset>
          <button className="primary">ثبت قانون پیشرفته</button>
        </form>
      </details>
    </>
  );
}
export function Decision({
  id,
  run,
  refresh,
}: {
  id: number;
  run: Run;
  refresh: () => Promise<unknown>;
}) {
  const { data, mutate } = useSWR<ApprovalStep[]>("engine/pending/" + id, api, {
    refreshInterval: 15000,
  });
  const [comment, set] = useState("");
  if (!data) return null;
  if (data.some((d) => !d.decided) && !data.some((d) => d.eligible))
    return <small>در انتظار تصمیم تأییدکننده</small>;
  return (
    <div className="line">
      <label>
        توضیح تصمیم
        <input
          value={comment}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {[true, false].map((approve) => (
        <button
          key={String(approve)}
          onClick={() =>
            run(async () => {
              await api("automation/decision/" + id, { approve, comment });
              set("");
              await mutate();
              await refresh();
            })
          }
        >
          {approve ? "تأیید" : "رد درخواست"}
        </button>
      ))}
    </div>
  );
}
