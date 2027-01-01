import useSWR from "swr";
import type { Branding } from "@desk/contracts";
import { useState } from "react";
import type { Ticket } from "@desk/contracts";
import { ThemeToggle } from "./theme";
export const status: Record<string, string> = {
  open: "باز",
  working: "در حال بررسی",
  waiting: "منتظر مشتری",
  resolved: "حل‌شده",
  closed: "بسته",
};
export const priorities: Record<string, string> = {
  urgent: "فوری",
  high: "زیاد",
  normal: "عادی",
  low: "کم",
};
export const channels: Record<string, string> = {
  portal: "پرتال",
  chat: "گفتگو",
  phone: "تلفن",
  email: "ایمیل",
};
export const categories = ["مالی", "فنی", "حساب کاربری", "سفارش", "سایر"];
export const done = (t: Ticket) => ["resolved", "closed"].includes(t.status);
export const fa = (v: number) => v.toLocaleString("fa-IR");
export const date = (s: string) =>
  new Date(s).toLocaleString("fa-IR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function age(s: string) {
  const n = Math.floor((Date.now() - Date.parse(s)) / 60000);
  return n < 1
    ? "اکنون"
    : n < 60
      ? fa(n) + " دقیقه پیش"
      : n < 1440
        ? fa(Math.floor(n / 60)) + " ساعت پیش"
        : fa(Math.floor(n / 1440)) + " روز پیش";
}
export async function api<T = unknown>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
): Promise<T> {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", "x-desk": "1" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (res.status === 401 && path !== "login" && path !== "me")
    location.reload();
  const result = await res.json().catch(() => null);
  if (!res.ok) {
    const server =
      typeof result?.message === "string" &&
      /[\u0600-\u06FF]/.test(result.message)
        ? result.message
        : "";
    throw Error(
      server ||
        (
          {
            400: "اطلاعات واردشده را بررسی کنید",
            401: "ایمیل، رمز عبور یا کد ورود نادرست است",
            403: "اجازه این کار را ندارید",
            409:
              method === "PATCH" && path.startsWith("tickets/")
                ? "تیکت تغییر کرده است؛ اطلاعات را بررسی کنید"
                : "امکان انجام این درخواست وجود ندارد",
            429: "کمی صبر کنید و دوباره تلاش کنید",
          } as Record<number, string>
        )[res.status] ||
        "ارتباط با سرور برقرار نشد",
    );
  }
  return result;
}
export type Run = (fn: () => Promise<void>) => void;
export const values = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;
export function Logo() {
  const { data } = useSWR<Branding>("branding", api);
  return (
    <div className="logo">
      {data?.logo ? (
        <img alt="" width={38} height={38} src={data.logo} />
      ) : (
        <svg
          width="38"
          height="38"
          viewBox="0 0 40 40"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 19A15 15 0 0 1 19 4H36V20A15 15 0 0 1 21 35H4l4-6a15 15 0 0 1-4-10Z"
            fill="var(--brand)"
          />
          <path
            d="M12 17h16M18 23h10"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span className="logo-name">{data?.name || "رسا"}</span>{" "}
      <span>میز پشتیبانی</span>
    </div>
  );
}
export function Pager({
  page,
  pages,
  onPage,
  label = "صفحه‌بندی",
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  label?: string;
}) {
  if (pages < 2) return null;
  return (
    <nav className="row pager" aria-label={label}>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        قبلی
      </button>
      <small>
        صفحه {fa(page)} از {fa(pages)}
      </small>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        بعدی
      </button>
    </nav>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span
      className="avatar"
      data-tone={Array.from(name).reduce((n, c) => n + c.charCodeAt(0), 0) % 6}
      aria-hidden="true"
    >
      {name
        .split(" ")
        .slice(0, 2)
        .map((x) => x[0])
        .join("‌")}
    </span>
  );
}
export function Options({ map }: { map: Record<string, string> }) {
  return (
    <>
      {Object.entries(map).map(([key, value]) => (
        <option key={key} value={key}>
          {value}
        </option>
      ))}
    </>
  );
}
export function Credentials({ name }: { name: boolean }) {
  return (
    <>
      {name && (
        <label>
          نام و نام خانوادگی
          <input required minLength={2} name="name" />
        </label>
      )}
      <label>
        ایمیل
        <input
          type="email"
          dir="ltr"
          required
          name="email"
          autoComplete="email"
          placeholder="name@example.com"
        />
      </label>
      <label>
        رمز عبور
        <input
          required
          name="password"
          dir="ltr"
          type="password"
          autoComplete={name ? "new-password" : "current-password"}
          minLength={10}
          placeholder="حداقل ۱۰ نویسه"
        />
      </label>
    </>
  );
}
export function Login({
  run,
  refresh,
}: {
  run: Run;
  refresh: () => Promise<void>;
}) {
  const { data: brand } = useSWR<Branding>("branding", api);
  const [register, set] = useState(false),
    [forgot, request] = useState(false),
    [sent, mark] = useState(false);
  const token =
    typeof window === "undefined"
      ? ""
      : location.hash.match(/^#reset=([a-f0-9]{64})$/)?.[1];
  if (token || forgot)
    return (
      <main className="login">
        <ThemeToggle />
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            run(async () => {
              if (token) {
                await api("reset", { password: d.password, token });
                location.replace("/");
                location.reload();
              } else {
                await api("forgot", d);
                mark(true);
              }
            });
          }}
        >
          <Logo />
          <h1>بازیابی رمز عبور</h1>
          {token ? (
            <label>
              رمز جدید
              <input required type="password" minLength={10} name="password" />
            </label>
          ) : (
            <label>
              ایمیل
              <input required name="email" type="email" />
            </label>
          )}
          {sent ? (
            <p>در صورت وجود حساب، پیوند بازیابی برایتان ارسال می‌شود.</p>
          ) : (
            <button className="primary">
              {token ? "ذخیره رمز جدید" : "درخواست پیوند"}
            </button>
          )}
          <a href="/">بازگشت به ورود</a>
        </form>
      </main>
    );
  return (
    <main className="login">
      <ThemeToggle />
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const data = values(e.currentTarget);
          run(async () => {
            if (register) await api("register", data);
            await api("login", data);
            await refresh();
          });
        }}
      >
        <Logo />
        <h1>
          {register
            ? "ساخت حساب مشتری"
            : brand?.greeting || "ورود به میز پشتیبانی"}
        </h1>
        <Credentials name={register} />
        {!register && brand?.sso && <a href="/api/sso/start">ورود سازمانی</a>}
        {!register && (
          <>
            <label>
              کد رمزساز (در صورت فعال بودن)
              <input
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                name="code"
                pattern="[0-9]{6}"
              />
            </label>
            <button type="button" onClick={() => request(true)}>
              رمز عبور را فراموش کرده‌ام
            </button>
          </>
        )}
        <button className="primary">
          {register ? "ثبت‌نام و ورود" : "ورود"}
        </button>
        <button type="button" onClick={() => set(!register)}>
          {register ? "ورود به حساب قبلی" : "ساخت حساب مشتری"}
        </button>
      </form>
    </main>
  );
}
export function overdue(t: Ticket) {
  return (
    !done(t) &&
    [!t.answered ? t.due : null, t.next_due, t.resolve_due].some(
      (s) => s && Date.parse(s) < Date.now(),
    )
  );
}
