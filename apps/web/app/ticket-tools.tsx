import { useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import type {
  User,
  Macro,
  Ticket,
  NotificationFeed,
  Activity,
  ClosingPolicy,
  Collaboration,
} from "@desk/contracts";
import { api, fa, date, Run, values } from "./common";
import { Confirm, Modal } from "./modal";
import { Bell, MessagesSquare, Users } from "lucide-react";
import { JalaliDate } from "./jalali-date";
import { AdminPanel, AdminShell, type AdminSection } from "./admin-shell";

export const eligible = (p: User) =>
  p.role === "admin" ||
  (p.role === "agent" && p.permissions?.includes("tickets"));
const macroTokens = [
  { token: "{{customer_name}}", label: "نام مشتری" },
  { token: "{{ticket_id}}", label: "شماره تیکت" },
  { token: "{{agent_name}}", label: "نام کارشناس" },
  { token: "{{subject}}", label: "موضوع تیکت" },
] as const;
export function Tools({
  me,
  run,
  categories,
}: {
  me: User;
  run: Run;
  categories: string[];
}) {
  const { data: macros = [], mutate } = useSWR<Macro[]>("macros", api);
  const [edit, set] = useState<Macro>();
  const [macroQuery, setMacroQuery] = useState("");
  const [tab, setTab] = useState("list");
  const listedMacros = macros.filter((m) =>
    [m.title, m.body, m.category, ...m.tags]
      .join(" ")
      .toLowerCase()
      .includes(macroQuery.trim().toLowerCase()),
  );
  const { data: policy, mutate: reload } = useSWR<ClosingPolicy>(
    me.role === "admin" ? "closing" : null,
    api,
  );
  const [saved, mark] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  function insertToken(token: string) {
    const el = bodyRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + token + el.value.slice(end);
    if (next.length > el.maxLength) return;
    el.value = next;
    el.focus();
    const pos = start + token.length;
    el.setSelectionRange(pos, pos);
  }
  const sections: AdminSection[] = [
    {
      id: "list",
      label: "پاسخ‌های ذخیره‌شده",
      count: macros.length ? fa(macros.length) : undefined,
    },
    { id: "compose", label: edit ? "ویرایش پاسخ" : "پاسخ جدید" },
  ];
  if (policy) sections.push({ id: "closing", label: "بستن خودکار" });
  const current = sections.some((s) => s.id === tab) ? tab : "list";
  function openCompose(next?: Macro) {
    set(next);
    setTab("compose");
  }
  return (
    <AdminShell
      lead="پاسخ آماده را از فهرست پیدا کنید، متن را جدا بنویسید و زمان بستن خودکار را در بخش خودش تنظیم کنید."
      sections={sections}
      current={current}
      onChange={setTab}
    >
      <AdminPanel
        id="list"
        current={current}
        title="پاسخ‌های ذخیره‌شده"
        lead="پاسخ را جستجو کنید، ویرایش کنید یا پاسخ تازه‌ای بسازید."
      >
        <div className="macro-toolbar">
          <label className="macro-search">
            جستجوی پاسخ آماده
            <input
              aria-label="جستجوی پاسخ آماده"
              placeholder="عنوان، متن، خدمت یا برچسب"
              value={macroQuery}
              onChange={(e) => setMacroQuery(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="primary"
            onClick={() => openCompose()}
          >
            پاسخ جدید
          </button>
        </div>
        {!macros.length ? (
          <div className="note-empty">
            <p>هنوز پاسخی ثبت نشده است</p>
            <small>اولین پاسخ آماده را از پاسخ جدید ذخیره کنید.</small>
          </div>
        ) : !listedMacros.length ? (
          <div className="note-empty">
            <p>پاسخی پیدا نشد</p>
            <small>عبارت دیگری جستجو کنید.</small>
          </div>
        ) : (
          <div className="macro-list">
            {listedMacros.map((m) => (
              <article className="macro-card" key={m.id}>
                <div>
                  <b>{m.title}</b>
                  <small>
                    {m.category || "همه خدمات"} ·{" "}
                    {m.active ? "فعال" : "غیرفعال"}
                  </small>
                  {!!m.tags.length && (
                    <p className="macro-tags">{m.tags.join("، ")}</p>
                  )}
                  <p>{m.body}</p>
                </div>
                <div className="row">
                  <button type="button" onClick={() => openCompose(m)}>
                    ویرایش
                  </button>
                  <Confirm
                    title="حذف پاسخ"
                    description={m.title}
                    action="حذف"
                    onConfirm={() =>
                      run(async () => {
                        await api("macros/" + m.id, undefined, "DELETE");
                        set(undefined);
                        await mutate();
                      })
                    }
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </AdminPanel>
      <AdminPanel
        id="compose"
        current={current}
        title={edit ? "ویرایش پاسخ" : "پاسخ جدید"}
        lead="مشخصات را پر کنید، متن را بنویسید و جای‌گذاری‌ها را با یک کلیک در متن بگذارید."
      >
        <form
          className="stack macro-compose"
          key={edit?.id ?? 0}
          onSubmit={(e) => {
            e.preventDefault();
            const el = e.currentTarget,
              d = values(el);
            run(async () => {
              await api("macros", {
                ...d,
                id: edit?.id,
                category: d.category || null,
                tags: d.tags
                  .split(/[,،]/)
                  .map((s) => s.trim())
                  .filter(Boolean),
                active: !!d.active,
              });
              await mutate();
              el.reset();
              set(undefined);
              setTab("list");
            });
          }}
        >
          <fieldset className="settings-group">
            <legend>مشخصات پاسخ</legend>
            <p>
              عنوان در فهرست دیده می‌شود. خدمت مشخص می‌کند پاسخ برای کدام
              تیکت‌ها پیشنهاد شود.
            </p>
            <div className="macro-compose-meta">
              <div className="macro-field">
                <label>
                  عنوان
                  <input
                    name="title"
                    defaultValue={edit?.title}
                    required
                    minLength={2}
                    autoComplete="off"
                  />
                </label>
                <small className="macro-help">
                  نام کوتاه برای پیدا کردن پاسخ.
                </small>
              </div>
              <div className="macro-field">
                <label>
                  خدمت
                  <select name="category" defaultValue={edit?.category || ""}>
                    <option value="">همه خدمات</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <small className="macro-help">
                  با «همه خدمات» در هر تیکتی قابل درج است.
                </small>
              </div>
            </div>
            <div className="macro-field">
              <label>
                برچسب‌ها
                <input
                  name="tags"
                  defaultValue={edit?.tags.join("، ")}
                  autoComplete="off"
                />
              </label>
              <small className="macro-help">
                چند برچسب را با ویرگول جدا کنید.
              </small>
            </div>
          </fieldset>
          <fieldset className="settings-group">
            <legend>متن پاسخ</legend>
            <p>این متن هنگام درج در تیکت داخل کادر پاسخ قرار می‌گیرد.</p>
            <div className="macro-field">
              <label>
                متن پاسخ
                <textarea
                  ref={bodyRef}
                  name="body"
                  defaultValue={edit?.body}
                  rows={8}
                  maxLength={12000}
                  required
                />
              </label>
              <small className="macro-help">
                جای خالی را با جای‌گذاری خودکار پر کنید تا هنگام درج در تیکت
                مقدار واقعی بیاید.
              </small>
            </div>
            <div className="macro-tokens">
              <small id="macro-token-help">
                روی هر مورد بزنید تا در محل نشانگر درج شود.
              </small>
              <div
                className="macro-token-list"
                role="group"
                aria-labelledby="macro-token-help"
              >
                {macroTokens.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => insertToken(item.token)}
                  >
                    <span>{item.label}</span>
                    <code dir="ltr">{item.token}</code>
                  </button>
                ))}
              </div>
            </div>
          </fieldset>
          <fieldset className="settings-group">
            <legend>نمایش در تیکت</legend>
            <label className="check">
              <input
                type="checkbox"
                name="active"
                defaultChecked={edit?.active ?? true}
              />
              فعال
            </label>
            <small className="macro-help">
              پاسخ غیرفعال در فهرست می‌ماند، ولی هنگام درج در تیکت دیده نمی‌شود.
            </small>
          </fieldset>
          <div className="line macro-compose-actions">
            <button className="primary">ذخیره پاسخ</button>
            <button
              type="button"
              onClick={() => {
                set(undefined);
                setTab("list");
              }}
            >
              انصراف
            </button>
          </div>
        </form>
      </AdminPanel>
      {policy && (
        <AdminPanel
          id="closing"
          current={current}
          title="بستن خودکار"
          lead="تعداد ساعت از آخرین تغییر تیکت را مشخص کنید. برای غیرفعال کردن، کادر را خالی بگذارید."
        >
          <form
            className="stack"
            onChange={() => mark(false)}
            onSubmit={(e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              run(async () => {
                await api("closing", {
                  resolved: Number(d.resolved) || null,
                  waiting: Number(d.waiting) || null,
                });
                await reload();
                mark(true);
              });
            }}
          >
            <div className="row">
              <label>
                حل‌شده
                <input
                  name="resolved"
                  min={1}
                  max={8760}
                  type="number"
                  defaultValue={policy.resolved ?? ""}
                />
              </label>
              <label>
                منتظر مشتری
                <input
                  name="waiting"
                  type="number"
                  min={1}
                  max={8760}
                  defaultValue={policy.waiting ?? ""}
                />
              </label>
            </div>
            <button className="primary">ذخیره زمان‌بندی</button>
            {saved && <small role="status">ذخیره شد</small>}
          </form>
        </AdminPanel>
      )}
    </AdminShell>
  );
}

export function InsertMacro({
  ticket,
  insert,
  run,
}: {
  ticket: Ticket;
  insert: (s: string) => void;
  run: Run;
}) {
  const [open, show] = useState(false),
    [q, set] = useState("");
  const { data = [] } = useSWR<Macro[]>(open ? "macros" : null, api);
  const found = data
    .filter(
      (m) =>
        m.active &&
        [m.body, m.title, m.category, ...m.tags]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.category === ticket.category) -
        Number(a.category === ticket.category),
    );
  return (
    <>
      <button
        type="button"
        className="upload"
        aria-label="پاسخ‌های آماده"
        title="پاسخ‌های آماده"
        onClick={() => show(true)}
      >
        <MessagesSquare />
      </button>
      {open && (
        <Modal title="درج پاسخ آماده" close={() => show(false)}>
          <div className="modal-body stack">
            <input
              aria-label="جستجوی پاسخ"
              placeholder="عنوان، متن، خدمت یا برچسب"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
            {!found.length && <p>پاسخی پیدا نشد.</p>}
            {found.map((m) => (
              <button
                type="button"
                className="macro-row"
                key={m.id}
                onClick={() =>
                  run(async () => {
                    const result = await api<{ body: string }>(
                      "macros/" + m.id + "/render",
                      { ticket: ticket.id },
                    );
                    insert(result.body);
                    show(false);
                  })
                }
              >
                <b>{m.title}</b>
                <small>{m.body}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
export function Notices({
  run,
  me,
  openTicket,
}: {
  run: Run;
  me: User;
  openTicket: (id: number) => void;
}) {
  const [open, show] = useState(false);
  const { data, mutate } = useSWR<NotificationFeed>("notices", api, {
    refreshInterval: 60000,
  });
  const { data: tasks = [] } = useSWR<Activity[]>(
    open && eligible(me) ? "activities" : null,
    api,
  );
  const unread = data?.items.some((n) => !n.seen);
  function go(id: number) {
    show(false);
    openTicket(id);
  }
  return (
    <>
      <button
        aria-label="اعلان‌ها"
        className="bell"
        data-unread={unread}
        onClick={() => show(true)}
      >
        <Bell />
      </button>
      {open && (
        <Modal title="اعلان‌ها و فعالیت‌ها" close={() => show(false)}>
          <div className="modal-body stack">
            {data && (
              <>
                <div className="line">
                  {(["inbox", "mail", "sms"] as const).map((k) => (
                    <label key={k} className="check">
                      <input
                        type="checkbox"
                        checked={data[k]}
                        onChange={() =>
                          run(async () => {
                            await api("preferences", {
                              mail: data.mail,
                              inbox: data.inbox,
                              sms: data.sms,
                              [k]: !data[k],
                            });
                            await mutate();
                          })
                        }
                      />
                      {k === "sms"
                        ? "پیامک"
                        : k === "mail"
                          ? "ایمیل"
                          : "داخل سامانه"}
                    </label>
                  ))}
                </div>
                {tasks.map((a) => (
                  <button
                    className="row"
                    key={a.id}
                    onClick={() => go(a.ticket)}
                  >
                    {a.title}
                    <small
                      className={Date.parse(a.due) < Date.now() ? "late" : ""}
                    >
                      {date(a.due)}
                    </small>
                  </button>
                ))}
                {unread && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await api("notices/read", {});
                        await mutate();
                      })
                    }
                  >
                    همه را خواندم
                  </button>
                )}
                {!data.items.length && <p>اعلانی ندارید.</p>}
                {data.items.map((n) => (
                  <button
                    className="row"
                    data-unread={!n.seen}
                    key={n.id}
                    onClick={() => go(n.ticket)}
                  >
                    <span>
                      #{fa(n.ticket)} · {n.body}
                    </span>
                    <small>{date(n.created)}</small>
                  </button>
                ))}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

export function Teamwork({
  id,
  me,
  people,
  run,
}: {
  id: number;
  me: User;
  people: User[];
  run: Run;
}) {
  const [open, show] = useState(false);
  const { data, mutate } = useSWR<Collaboration>(
    open ? "collaboration/" + id : null,
    api,
  );
  const { mutate: refresh } = useSWRConfig();
  const staff = people.filter(eligible);
  const [version, set] = useState(0);
  return (
    <>
      <button
        type="button"
        title="همکاری و فعالیت‌ها"
        aria-label="همکاری و فعالیت‌ها"
        onClick={() => show(true)}
      >
        <Users />
      </button>
      {open && (
        <Modal title="همکاری و فعالیت‌ها" close={() => show(false)}>
          <div className="modal-body stack">
            {data && (
              <>
                <details>
                  <summary>دنبال‌کنندگان · {fa(data.watchers.length)}</summary>
                  {staff.map((p) => (
                    <label className="check" key={p.id}>
                      <input
                        type="checkbox"
                        checked={data.watchers.includes(p.id)}
                        onChange={() =>
                          run(async () => {
                            await api("collaboration/" + id, {
                              person: p.id,
                              watch: !data.watchers.includes(p.id),
                            });
                            await mutate();
                          })
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                </details>
                {data.activities.map((a) => (
                  <div className="row" key={a.id}>
                    <span>
                      {a.title}
                      <small>
                        {people.find((p) => p.id === a.person)?.name} ·{" "}
                        {date(a.due)}
                      </small>
                    </span>
                    {a.done
                      ? "انجام شد"
                      : (me.id === a.person || me.role === "admin") && (
                          <button
                            onClick={() =>
                              run(async () => {
                                await api("activity/" + a.id + "/done", {});
                                await mutate();
                                await refresh("activities");
                              })
                            }
                          >
                            تکمیل
                          </button>
                        )}
                  </div>
                ))}
                <form
                  className="stack"
                  key={version}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = values(e.currentTarget),
                      invites = new FormData(e.currentTarget)
                        .getAll("invites")
                        .map(Number);
                    run(async () => {
                      if (!d.day) throw Error("تاریخ فعالیت را انتخاب کنید");
                      const due = new Date(d.day + "T" + d.time);
                      await api("activities/" + id, {
                        title: d.title,
                        kind: d.kind,
                        person: Number(d.person),
                        invites,
                        due: due.toISOString(),
                        reminder: d.remind
                          ? new Date(
                              due.getTime() - Number(d.remind) * 60000,
                            ).toISOString()
                          : null,
                      });
                      await mutate();
                      await refresh("activities");
                      set(version + 1);
                    });
                  }}
                >
                  <label>
                    عنوان فعالیت
                    <input name="title" required minLength={2} />
                  </label>
                  <div className="row">
                    <label>
                      نوع
                      <select name="kind">
                        <option value="task">وظیفه</option>
                        <option value="meeting">جلسه</option>
                        <option value="call">تماس</option>
                      </select>
                    </label>
                    <label>
                      دعوت همکاران
                      <select multiple name="invites">
                        {staff.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      مسئول
                      <select name="person" defaultValue={me.id}>
                        {staff.map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="row">
                    <label>
                      تاریخ
                      <JalaliDate name="day" required label="تاریخ فعالیت" />
                    </label>
                    <label>
                      ساعت محلی
                      <input name="time" type="time" required />
                    </label>
                  </div>
                  <label>
                    دقیقه‌های پیش از موعد برای یادآوری
                    <input name="remind" type="number" min={0} max={43200} />
                  </label>
                  <button className="primary">ثبت فعالیت</button>
                </form>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
