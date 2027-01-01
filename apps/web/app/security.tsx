import { AuditLog, Controls } from "./control";
import { useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { Run, api, fa, values } from "./common";
import type { User } from "@desk/contracts";
import { AdminPanel, AdminShell, type AdminSection } from "./admin-shell";
const rights = {
  tickets: "رسیدگی به تیکت‌ها",
  assign: "ارجاع",
  reports: "گزارش‌ها",
  publish: "انتشار مقاله",
  approve: "تأیید درخواست",
  surveys: "مدیریت نظرسنجی",
  macros: "مدیریت پاسخ‌های آماده",
  kb_edit: "نگارش دانشنامه",
  kb_publish: "تأیید انتشار دانشنامه",
  chat: "نظارت گفتگو",
  audit: "گزارش امنیتی",
  modules: "ماژول‌ها",
};
export function Security({
  me,
  people,
  run,
}: {
  me: User;
  people: User[];
  run: Run;
}) {
  const [secret, set] = useState(""),
    [saved, mark] = useState(0);
  const { mutate } = useSWRConfig();
  const agents = people.filter((p) => p.role === "agent");
  const [agentId, pickAgent] = useState(agents[0]?.id ?? 0);
  const sections = useMemo(() => {
    const items: AdminSection[] = [{ id: "mfa", label: "ورود دومرحله‌ای" }];
    if (me.role !== "customer")
      items.push({
        id: "audit",
        label: me.role === "admin" || me.permissions?.includes("audit")
          ? "رویدادهای امنیتی"
          : "تاریخچه ورود",
      });
    if (me.role === "admin") {
      items.push(
        { id: "policy", label: "سیاست امنیتی" },
        { id: "org", label: "چارت و نقش‌ها" },
        { id: "scope", label: "دامنه دسترسی" },
        { id: "keys", label: "کلیدها و وب‌هوک" },
      );
    }
    if (me.role === "admin" || me.permissions?.includes("tickets"))
      items.push({ id: "duty", label: "وضعیت ارجاع" });
    if (me.role === "admin")
      items.push({
        id: "agents",
        label: "دسترسی کارشناسان",
        count: agents.length ? fa(agents.length) : undefined,
      });
    return items;
  }, [me, agents.length]);
  const [tab, setTab] = useState(sections[0].id);
  const current = sections.some((s) => s.id === tab) ? tab : sections[0].id;
  const selected = agents.find((p) => p.id === agentId) ?? agents[0];
  return (
    <AdminShell
      lead="ورود، سیاست امنیتی و مجوز کارشناسان را از بخش‌های همین صفحه تنظیم کنید."
      sections={sections}
      current={current}
      onChange={setTab}
    >
      <AdminPanel
        id="mfa"
        current={current}
        title="ورود دومرحله‌ای"
        lead="کلید راه‌اندازی را در برنامه رمزساز وارد کنید و با کد شش‌رقمی تأیید کنید."
      >
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const data = values(e.currentTarget);
            run(async () => {
              if (!secret && !me.mfa_enabled)
                set((await api<{ secret: string }>("mfa/start", data)).secret);
              else {
                await api("mfa/confirm", data);
                location.reload();
              }
            });
          }}
        >
          {secret && (
            <>
              <p>
                این کلید را در برنامه رمزساز خود وارد کنید. پس از تأیید، با کد
                دوره بعد وارد شوید.
              </p>
              <code dir="ltr">{secret}</code>
            </>
          )}
          {secret || me.mfa_enabled ? (
            <label>
              کد شش‌رقمی برنامه رمزساز
              <input
                key="code"
                dir="ltr"
                inputMode="numeric"
                required
                name="code"
                pattern="[0-9]{6}"
              />
            </label>
          ) : (
            <label>
              رمز عبور فعلی
              <input
                key="password"
                dir="ltr"
                type="password"
                name="password"
                required
              />
            </label>
          )}
          <button className="primary">
            {me.mfa_enabled
              ? "غیرفعال‌سازی و خروج"
              : secret
                ? "فعال‌سازی و خروج"
                : "دریافت کلید راه‌اندازی"}
          </button>
        </form>
      </AdminPanel>
      {me.role !== "customer" && (
        <AdminPanel
          id="audit"
          current={current}
          title={
            me.role === "admin" || me.permissions?.includes("audit")
              ? "رویدادهای امنیتی"
              : "تاریخچه ورود"
          }
          lead="رویدادها را با شناسه کاربر، نام رویداد یا تاریخ جلالی فیلتر کنید."
        >
          <AuditLog
            plain
            admin={me.role === "admin" || !!me.permissions?.includes("audit")}
          />
        </AdminPanel>
      )}
      {me.role === "admin" && (
        <>
          <AdminPanel
            id="policy"
            current={current}
            title="سیاست امنیتی"
            lead="طول رمز، نشست و محدودیت ورود را یکجا ذخیره کنید."
          >
            <Controls run={run} rights={rights} panel="policy" />
          </AdminPanel>
          <AdminPanel
            id="org"
            current={current}
            title="چارت سازمانی و نقش‌ها"
            lead="واحدها و نقش‌های آماده را بسازید تا دامنه دسترسی روی آن‌ها سوار شود."
          >
            <Controls run={run} rights={rights} panel="org" />
          </AdminPanel>
          <AdminPanel
            id="scope"
            current={current}
            title="دامنه دسترسی کاربران و شرکت‌ها"
            lead="برای هر کاربر واحد، شرکت و تیم مجاز را مشخص کنید."
          >
            <Controls run={run} rights={rights} panel="scope" />
          </AdminPanel>
          <AdminPanel
            id="keys"
            current={current}
            title="کلیدهای وب‌سرویس و وب‌هوک"
            lead="کلید تازه فقط یک بار نمایش داده می‌شود. وب‌هوک را با نشانی HTTPS ثبت کنید."
          >
            <Controls run={run} rights={rights} panel="keys" />
          </AdminPanel>
        </>
      )}
      {(me.role === "admin" || me.permissions?.includes("tickets")) && (
        <AdminPanel
          id="duty"
          current={current}
          title="وضعیت ارجاع"
          lead="مشخص کنید آیا تیکت جدید می‌تواند به شما برسد."
        >
          <div className="row availability-actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                run(async () => {
                  await api("availability", { online: true });
                })
              }
            >
              آماده ارجاع
            </button>
            <button
              type="button"
              onClick={() =>
                run(async () => {
                  await api("availability", { online: false });
                })
              }
            >
              خارج از دسترس
            </button>
          </div>
        </AdminPanel>
      )}
      {me.role === "admin" && (
        <AdminPanel
          id="agents"
          current={current}
          title="دسترسی کارشناسان"
          lead="یک کارشناس را انتخاب کنید، مجوزها را عوض کنید و ذخیره کنید."
        >
          {!agents.length ? (
            <div className="note-empty">
              <p>کارشناسی ثبت نشده</p>
              <small>از صفحه مخاطبان یک کارشناس بسازید.</small>
            </div>
          ) : (
            <div className="admin-split">
              <div className="admin-people" role="list">
                {agents.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="listitem"
                    className={selected?.id === p.id ? "current" : ""}
                    aria-current={selected?.id === p.id ? "true" : undefined}
                    onClick={() => pickAgent(p.id)}
                  >
                    <bdi>{p.name}</bdi>
                    <small dir="ltr">{p.email}</small>
                  </button>
                ))}
              </div>
              {selected && (
                <form
                  key={selected.id}
                  className="stack"
                  onChange={() => mark(0)}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const permissions = new FormData(e.currentTarget).getAll(
                      "access",
                    );
                    run(async () => {
                      await api("agents/" + selected.id + "/access", {
                        permissions,
                      });
                      await Promise.all([
                        mutate("people"),
                        mutate("people?scope=staff"),
                        mutate(
                          (k) =>
                            typeof k === "string" && k.startsWith("people?page="),
                        ),
                      ]);
                      mark(selected.id);
                    });
                  }}
                >
                  <div className="perm-grid">
                    {Object.entries(rights).map(([key, v]) => (
                      <label className="check" key={key}>
                        <input
                          type="checkbox"
                          name="access"
                          value={key}
                          defaultChecked={selected.permissions?.includes(key)}
                        />
                        {v}
                      </label>
                    ))}
                  </div>
                  <button className="primary">ذخیره دسترسی‌ها</button>
                  {saved === selected.id && <small role="status">ذخیره شد</small>}
                </form>
              )}
            </div>
          )}
        </AdminPanel>
      )}
    </AdminShell>
  );
}
