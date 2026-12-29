import { useState } from "react";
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

export const eligible = (p: User) =>
  p.role === "admin" ||
  (p.role === "agent" && p.permissions?.includes("tickets"));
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
  const { data: policy, mutate: reload } = useSWR<ClosingPolicy>(
    me.role === "admin" ? "closing" : null,
    api,
  );
  const [saved, mark] = useState(false);
  return (
    <section className="workspace settings stack">
      <form
        className="stack"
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
          });
        }}
      >
        <h2>{edit ? "ویرایش پاسخ" : "پاسخ جدید"}</h2>
        <div className="row">
          <label>
            عنوان
            <input
              name="title"
              defaultValue={edit?.title}
              required
              minLength={2}
            />
          </label>
          <label>
            خدمت
            <select name="category" defaultValue={edit?.category || ""}>
              <option value="">همه خدمات</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          متن پاسخ
          <textarea
            name="body"
            defaultValue={edit?.body}
            rows={4}
            maxLength={12000}
            required
          />
        </label>
        <small>جای‌گذاری خودکار</small>
        <code dir="ltr">
          {"{{customer_name}}  {{ticket_id}}  {{agent_name}}  {{subject}}"}
        </code>
        <label>
          برچسب‌ها با جداکننده ویرگول
          <input name="tags" defaultValue={edit?.tags.join("، ")} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            name="active"
            defaultChecked={edit?.active ?? true}
          />
          فعال
        </label>
        <div className="line">
          <button className="primary">ذخیره پاسخ</button>
          {edit && (
            <button type="button" onClick={() => set(undefined)}>
              انصراف
            </button>
          )}
        </div>
      </form>
      {!macros.length && <p>هنوز پاسخی ثبت نشده است.</p>}
      {macros.map((m) => (
        <div className="row" key={m.id}>
          <b>{m.title}</b>
          <small>
            {m.category || "همه خدمات"} · {m.active ? "فعال" : "غیرفعال"}
          </small>
          <button
            onClick={() => {
              set(m);
              document.querySelector(".workspace")?.scrollTo(0, 0);
            }}
          >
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
      ))}
      {policy && (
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
          <h2>بستن خودکار</h2>
          <small>
            تعداد ساعت از آخرین تغییر تیکت را مشخص کنید. برای غیرفعال کردن، کادر
            را خالی بگذارید.
          </small>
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
      )}
    </section>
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
