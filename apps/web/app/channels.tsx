import useSWR from "swr";
import type {
  User,
  ChannelSettings,
  MailboxConfig,
  ChatSummary,
  CallLog,
  Named,
} from "@desk/contracts";
import { api, fa, age, date, values, Run } from "./common";
import { csv } from "./export";
import { Confirm } from "./modal";
type Props = {
  me: User;
  people: User[];
  run: Run;
  categories: string[];
  open: (id: number) => void;
};
export function Dial({
  person,
  ticket,
  run,
  admin,
}: {
  person: number;
  ticket?: number;
  run: Run;
  admin?: boolean;
}) {
  return (
    <details className="dial">
      <summary>تماس</summary>
      <div className="dial-panel">
        {admin && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const { phone } = values(e.currentTarget);
              run(async () => {
                await api("phonebook", { person, phone });
              });
            }}
          >
            <label>
              شماره تلفن
              <input
                dir="ltr"
                name="phone"
                placeholder="+989…"
                required
              />
            </label>
            <button>ثبت شماره</button>
          </form>
        )}
        <button
          type="button"
          onClick={() =>
            run(async () => {
              await api("dial", { person, ticket });
            })
          }
        >
          شماره‌گیری
        </button>
      </div>
    </details>
  );
}
export function Caller({ open }: { open: (id: number) => void }) {
  const { data } = useSWR<CallLog[]>("calls", api, { refreshInterval: 15000 });
  const c = data?.[0];
  return c?.name &&
    c.direction === "inbound" &&
    Date.now() - Date.parse(c.created) < 60000 &&
    c.ticket ? (
    <button role="status" onClick={() => open(c.ticket!)}>
      تماس ورودی · {c.name}
    </button>
  ) : null;
}
export function Channels({ me, people, run, categories, open }: Props) {
  const admin = me.role === "admin";
  const { data, mutate } = useSWR<{
    settings: ChannelSettings;
    boxes: MailboxConfig[];
    teams: Named[];
  }>(admin ? "integrations" : null, api);
  const { data: chats = [], mutate: reload } = useSWR<ChatSummary[]>(
    "chats",
    api,
    { refreshInterval: 10000 },
  );
  const { data: calls = [] } = useSWR<CallLog[]>("calls", api, {
    refreshInterval: 15000,
  });
  const s = data?.settings,
    w = s?.widget;
  const act = (ticket: number, action: string, team?: number) =>
    run(async () => {
      await api("chats", { ticket, action, team });
      await reload();
    });
  const box = (b?: MailboxConfig) => (
    <form
      key={b?.alias ?? "new"}
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        const d = values(e.currentTarget);
        run(async () => {
          await api("mailboxes", {
            ...d,
            team: +d.team || null,
            enabled: !!d.enabled,
          });
          await mutate();
        });
      }}
    >
      <label>
        شناسه صندوق
        <input
          name="alias"
          required
          pattern="[A-Z][A-Z0-9_]*"
          placeholder="SUPPORT"
          defaultValue={b?.alias}
          readOnly={!!b}
        />
      </label>
      <label>
        خدمت
        <select name="category" defaultValue={b?.category}>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        تیم
        <select name="team" defaultValue={b?.team ?? ""}>
          <option value="">پیش‌فرض</option>
          {data?.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          name="enabled"
          type="checkbox"
          defaultChecked={b?.enabled ?? true}
        />
        فعال
      </label>
      <button>ذخیره صندوق</button>
      {b?.last_check && (
        <small>
          {date(b.last_check)} · {b.problem ? "خطا" : "بررسی شد"}
        </small>
      )}
    </form>
  );
  return (
    <section className="workspace settings stack">
      <h2>گفتگوهای وب</h2>
      {!chats.length && (
        <div className="note-empty">
          <p>گفتگویی ثبت نشده است</p>
          <small>گفتگوهای ابزارک وب پس از اولین پیام اینجا دیده می‌شوند.</small>
        </div>
      )}
      {chats.map((c) => (
        <details key={c.id}>
          <summary>
            {c.name} ·{" "}
            {c.archived
              ? "بایگانی"
              : c.answered
                ? "پاسخ داده شده"
                : "منتظر پاسخ"}{" "}
            · {age(c.created)} ·{" "}
            {people.find((p) => p.id === c.agent)?.name ?? "بدون مسئول"}
          </summary>
          <p>
            {c.email} · {c.subject} · امتیاز {c.score ? fa(c.score) : "—"} ·
            انتظار{" "}
            {fa(
              Math.max(
                0,
                Math.floor(
                  ((c.answered ? Date.parse(c.answered) : Date.now()) -
                    Date.parse(c.created)) /
                    60000,
                ),
              ),
            )}{" "}
            دقیقه
          </p>
          <div className="row">
            <button onClick={() => open(c.id)}>پاسخ و ارجاع</button>
            {c.visitor && (
              <>
                <button
                  onClick={() => act(c.id, c.archived ? "resume" : "archive")}
                >
                  {c.archived ? "بازگشایی" : "بایگانی"}
                </button>
                <Confirm
                  title="مسدود کردن"
                  action="مسدود کردن"
                  description={c.name}
                  onConfirm={() => act(c.id, "block")}
                />
              </>
            )}
            <button onClick={() => act(c.id, "convert")}>تبدیل به تیکت</button>
            {data && (
              <select
                aria-label="انتقال به تیم"
                value=""
                onChange={(e) => act(c.id, "team", +e.target.value)}
              >
                <option value="">انتقال به تیم</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </details>
      ))}
      <details>
        <summary>تاریخچه تماس‌ها</summary>
        {!calls.length ? (
          <div className="note-empty">
            <p>تماسی ثبت نشده</p>
            <small>پس از اتصال مرکز تلفن، تماس‌ها اینجا فهرست می‌شوند.</small>
          </div>
        ) : (
          <button
            onClick={() =>
              csv("calls", [
                Object.keys(calls[0]),
                ...calls.map((c) => Object.values(c)),
              ])
            }
          >
            خروجی تماس‌ها
          </button>
        )}
        {calls.map((c) => (
          <div className="row" key={c.id}>
            {date(c.created)} · {c.name}{" "}
            <bdi>
              {c.caller} → {c.recipient}
            </bdi>{" "}
            {c.duration != null && fa(c.duration) + " ثانیه"}{" "}
            {c.ticket && (
              <button onClick={() => open(c.ticket!)}>
                تیکت {fa(c.ticket)}
              </button>
            )}
            {c.recording && (
              <a href={c.recording} target="_blank" rel="noreferrer">
                ضبط تماس
              </a>
            )}
          </div>
        ))}
      </details>
      {s && w && (
        <>
          <details>
            <summary>اتصال صندوق ایمیل</summary>
            {data?.boxes.map((b) => box(b))}
            {box()}
          </details>
          <details className="channel-settings">
            <summary>تنظیمات کانال‌ها و ابزارک</summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const d = values(e.currentTarget);
                run(async () => {
                  await api("integrations", {
                    sms: d.sms,
                    pbx: !!d.pbx,
                    messenger: !!d.messenger,
                    template: d.template,
                    origins: d.origins.split(/\s+/).filter(Boolean),
                    widget: {
                      label: d.label,
                      greeting: d.greeting,
                      side: d.side,
                      agent: d.agent,
                      color: d.color,
                      service: !!d.service,
                      identified: !!d.identified,
                    },
                  });
                  await mutate();
                });
              }}
            >
              <fieldset className="settings-group">
                <legend>کانال‌های پیام</legend>
                <p>پیامک، تلفن و پیام‌رسان را جداگانه روشن یا خاموش کنید.</p>
                <label>
                  ارائه‌دهنده پیامک
                  <select name="sms" defaultValue={s.sms}>
                    <option value="twilio">Twilio</option>
                    <option value="kavenegar">کاوه‌نگار</option>
                  </select>
                </label>
                <div className="choice-grid">
                  <label className="check">
                    <input type="checkbox" name="pbx" defaultChecked={s.pbx} />
                    مرکز تلفن
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      name="messenger"
                      defaultChecked={s.messenger}
                    />
                    پیام‌رسان
                  </label>
                </div>
              </fieldset>
              <fieldset className="settings-group">
                <legend>قالب ایمیل</legend>
                <label>
                  متن قالب · {"{{message}}"}
                  <textarea name="template" defaultValue={s.template} required />
                </label>
              </fieldset>
              <fieldset className="settings-group">
                <legend>ابزارک گفتگو</legend>
                <div
                  className="widget-preview"
                  style={{ borderInlineStartColor: w.color }}
                >
                  <strong>{w.label}</strong>
                  <p>{w.greeting}</p>
                  <small>
                    {w.agent} · {w.side === "left" ? "چپ صفحه" : "راست صفحه"}
                  </small>
                </div>
                <div className="field-grid">
                  {(["label", "greeting", "agent", "color"] as const).map(
                    (k, i) => (
                      <label key={k}>
                        {["عنوان", "خوشامد", "نام نمایشی کارشناس", "رنگ"][i]}
                        <input
                          type={i === 3 ? "color" : "text"}
                          required
                          name={k}
                          defaultValue={w[k]}
                        />
                      </label>
                    ),
                  )}
                  <label>
                    موقعیت
                    <select name="side" defaultValue={w.side}>
                      <option value="right">راست</option>
                      <option value="left">چپ</option>
                    </select>
                  </label>
                </div>
                <div className="choice-grid">
                  <label className="check">
                    <input
                      name="service"
                      type="checkbox"
                      defaultChecked={w.service}
                    />
                    انتخاب خدمت
                  </label>
                  <label className="check">
                    <input
                      name="identified"
                      type="checkbox"
                      defaultChecked={w.identified}
                    />
                    نام و ایمیل ضروری
                  </label>
                </div>
              </fieldset>
              <fieldset className="settings-group">
                <legend>نصب ابزارک</legend>
                <label>
                  مبدأهای مجاز ابزارک (هر خط یک نشانی)
                  <textarea
                    dir="ltr"
                    name="origins"
                    defaultValue={s.origins.join("\n")}
                  />
                </label>
                <code dir="ltr" className="install-code">
                  {'<script defer src="' +
                    location.origin +
                    '/rasa.js"></script>'}
                </code>
              </fieldset>
              <button className="primary">ذخیره کانال‌ها</button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
