import { AuditLog, Controls } from "./control";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { Run, api, values } from "./common";
import type { User } from "@desk/contracts";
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
  return (
    <section className="workspace stack settings security">
      <h2>ورود دومرحله‌ای</h2>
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
      {me.role !== "customer" && (
        <AuditLog
          admin={me.role === "admin" || !!me.permissions?.includes("audit")}
        />
      )}
      {me.role === "admin" && <Controls run={run} rights={rights} />}
      {(me.role === "admin" || me.permissions?.includes("tickets")) && (
        <div className="row">
          <button
            onClick={() =>
              run(async () => {
                await api("availability", { online: true });
              })
            }
          >
            آماده ارجاع
          </button>
          <button
            onClick={() =>
              run(async () => {
                await api("availability", { online: false });
              })
            }
          >
            خارج از دسترس
          </button>
        </div>
      )}
      {me.role === "admin" && (
        <>
          <h2>دسترسی کارشناسان</h2>
          {people
            .filter((p) => p.role === "agent")
            .map((p) => (
              <details key={p.id}>
                <summary>
                  <bdi>{p.name}</bdi> · <bdi dir="ltr">{p.email}</bdi>
                </summary>
                <form
                  className="stack"
                  onChange={() => mark(0)}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const permissions = new FormData(e.currentTarget).getAll(
                      "access",
                    );
                    run(async () => {
                      await api("agents/" + p.id + "/access", { permissions });
                      await Promise.all([
                        mutate("people"),
                        mutate("people?scope=staff"),
                      ]);
                      mark(p.id);
                    });
                  }}
                >
                  {Object.entries(rights).map(([key, v]) => (
                    <label className="check" key={key}>
                      <input
                        type="checkbox"
                        name="access"
                        value={key}
                        defaultChecked={p.permissions?.includes(key)}
                      />
                      {v}
                    </label>
                  ))}
                  <button className="primary">ذخیره دسترسی‌ها</button>
                  {saved === p.id && "ذخیره شد"}
                </form>
              </details>
            ))}
        </>
      )}
    </section>
  );
}
