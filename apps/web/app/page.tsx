"use client";
import { useState, useRef, useEffect } from "react";
import { Security } from "./security";
import { Surveys } from "./surveys";
import { Automation, Deliveries } from "./operations";
import useSWR, { useSWRConfig } from "swr";
import {
  ShieldCheck,
  ClipboardList,
  GitBranch,
  Send,
  Inbox,
  BookOpen,
  Users,
  ChartNoAxesCombined,
  Workflow,
  LogOut,
  Plus,
  Search,
  Menu,
  X,
  SlidersHorizontal,
  RefreshCw,
  MessageCircle,
  Library,
} from "lucide-react";
import type { User, TicketPage, Service } from "@desk/contracts";
import {
  Logo,
  Avatar,
  api,
  Login,
  Run,
  age,
  fa,
  status,
  priorities,
  Options,
  categories as defaults,
} from "./common";
import { Create, Thread, threadPath } from "./thread";
import { Workspace } from "./workspace";
const pages = [
  "صندوق تیکت‌ها",
  "دانشنامه",
  "مخاطبان",
  "گزارش‌ها",
  "ارجاع خودکار",
  "خدمات",
  "گردش کار",
  "نظرسنجی‌ها",
  "صف ارسال",
  "امنیت و دسترسی",
];
const icons = [
  Inbox,
  BookOpen,
  Users,
  ChartNoAxesCombined,
  Workflow,
  Library,
  GitBranch,
  ClipboardList,
  Send,
  ShieldCheck,
];
export default function Home() {
  const {
    data: me,
    error,
    mutate,
  } = useSWR<User>("me", (k) => api(k), {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  const [msg, notify] = useState(""),
    busy = useRef(false);
  const run: Run = async (fn) => {
    if (busy.current) return;
    busy.current = true;
    notify("");
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      busy.current = false;
    }
  };
  return (
    <>
      {msg && (
        <button role="alert" className="toast" onClick={() => notify("")}>
          {msg}
          <X />
        </button>
      )}
      {me ? (
        <Desk me={me} run={run} message={msg} />
      ) : error ? (
        <Login
          run={run}
          refresh={async () => {
            await mutate();
          }}
        />
      ) : (
        <main className="login">
          <Logo />
        </main>
      )}
    </>
  );
}
function Desk({ me, run, message }: { me: User; run: Run; message: string }) {
  const agent = me.role !== "customer";
  const canRead = me.role !== "agent" || !!me.permissions?.includes("tickets");
  const [page, go] = useState(canRead ? 0 : 1),
    [query, search] = useState(""),
    [filter, choose] = useState(0),
    [key, pick] = useState(0),
    [modal, show] = useState(false),
    [menu, toggle] = useState(false),
    [priority, setP] = useState(""),
    [state, setS] = useState(""),
    [filters, expand] = useState(false);
  const { data: people = [] } = useSWR<User[]>(
    agent ? (modal || page === 2 ? "people" : "people?scope=staff") : null,
    (k: string) => api<User[]>(k),
  );
  const tabs = agent
    ? ["همه", "من", "بدون مسئول", "معوق"]
    : ["همه", "فعال", "پایان‌یافته"];
  const [history, setHistory] = useState<string[]>([]);
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(query.trim());
      setHistory([]);
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);
  const params = new URLSearchParams({
    view: (agent
      ? ["all", "mine", "unassigned", "overdue"]
      : ["all", "active", "finished"])[filter],
    q: term,
  });
  if (priority) params.set("priority", priority);
  if (state) params.set("status", state);
  if (history.length) params.set("cursor", history.at(-1)!);
  const {
    data: queue,
    mutate: reload,
    error,
    isLoading,
  } = useSWR<TicketPage>(
    canRead && page === 0 ? "tickets/queue?" + params : null,
    (k: string) => api<TicketPage>(k),
    { refreshInterval: 60000 },
  );
  const rows = queue?.items ?? [];
  const { data: active, mutate: refreshCount } = useSWR<{ count: number }>(
    canRead ? "tickets/active-count" : null,
    (k: string) => api<{ count: number }>(k),
    { refreshInterval: 60000 },
  );
  const refresh = () => Promise.all([reload(), refreshCount()]);
  const { mutate: revalidate } = useSWRConfig();
  const [pin, setPin] = useState(0);
  const selected = rows.find((t) => t.id === (key || pin)) || rows[0];
  useEffect(() => {
    if (selected) setPin(selected.id);
  }, [selected?.id]);

  const current = useRef(selected?.id);
  current.current = selected?.id;
  useEffect(() => {
    if (!canRead || page !== 0) return;
    const stream = new EventSource("/api/live");
    let wake: ReturnType<typeof setTimeout> | undefined;
    let changed = false;
    stream.onmessage = (e) => {
      if (e.data === "ping") return;
      changed ||= Number(e.data) === current.current;
      if (!wake)
        wake = setTimeout(() => {
          wake = undefined;
          void reload();
          void refreshCount();
          if (changed && current.current)
            void revalidate(threadPath(current.current));
          changed = false;
        }, 200);
    };
    return () => {
      stream.close();
      clearTimeout(wake);
    };
  }, [canRead, page, revalidate, reload, refreshCount]);
  const { data: services = [] } = useSWR<Service[]>("services", (k: string) =>
    api<Service[]>(k),
  );
  const categories = Array.from(
    new Set([...defaults, ...services.map((s) => s.category)]),
  );
  const props = { me, people, refresh, run, categories, services };
  function navigate(index: number) {
    go(index);
    setHistory([]);
    setTerm("");
    toggle(false);
    pick(0);
    search("");
    choose(0);
    setP("");
    setS("");
  }
  return (
    <main className="shell">
      {menu && (
        <button
          className="shade"
          aria-label="بستن منو"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={menu ? "visible" : ""}>
        <Logo />
        <button
          className="primary"
          disabled={!canRead}
          onClick={() => {
            toggle(false);
            show(true);
          }}
        >
          <Plus />
          تیکت جدید
        </button>
        <nav>
          {pages.map((title, i) => {
            const Icon = icons[i];
            return (
              (i === 1 ||
                (i === 0 && canRead) ||
                i === 9 ||
                (agent &&
                  (i === 2 ||
                    (i === 3 && me.permissions?.includes("reports")) ||
                    (i === 7 && me.permissions?.includes("surveys")))) ||
                me.role === "admin") && (
                <button
                  key={i}
                  className={page === i ? "current" : ""}
                  onClick={() => navigate(i)}
                >
                  <Icon />
                  {title}
                  {i === 0 && <b>{fa(active?.count ?? 0)}</b>}
                </button>
              )
            );
          })}
        </nav>
        <div className="profile line">
          <Avatar name={me.name} />
          <div>
            <b>{me.name}</b>
            <small>
              {
                { customer: "مشتری", agent: "کارشناس", admin: "مدیر سیستم" }[
                  me.role
                ]
              }
            </small>
          </div>
          <button
            aria-label="خروج"
            onClick={() =>
              run(async () => {
                await api("logout", {});
                location.reload();
              })
            }
          >
            <LogOut />
          </button>
        </div>
      </aside>
      <div
        className={
          "content " + (page === 0 && key && selected ? "reading" : "")
        }
      >
        <div className="top row">
          <div className="line">
            <button
              className="menu"
              aria-label="منو"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <h1>{pages[page]}</h1>
          </div>
          <div className="line">
            <time>
              {new Date().toLocaleDateString("fa-IR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </time>
            <button
              aria-label="تازه‌سازی"
              onClick={() => {
                void refresh();
                if (page === 3) void revalidate("reports/dashboard");
                if (selected) void revalidate(threadPath(selected.id));
              }}
            >
              <RefreshCw />
            </button>
          </div>
        </div>
        {page === 0 ? (
          <div className="inbox">
            <section className="queue">
              <div className="tools">
                <div className="line">
                  <label className="search">
                    <Search />
                    <input
                      aria-label="جستجو"
                      placeholder="جستجوی تیکت، نام یا شماره…"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <button
                    className={filters || priority || state ? "current" : ""}
                    aria-label="فیلترها"
                    onClick={() => expand(!filters)}
                  >
                    <SlidersHorizontal />
                  </button>
                </div>
                {filters && (
                  <div className="line filters">
                    <select
                      aria-label="فیلتر اولویت"
                      value={priority}
                      onChange={(e) => {
                        setHistory([]);
                        setP(e.target.value);
                      }}
                    >
                      <option value="">همه اولویت‌ها</option>
                      <Options map={priorities} />
                    </select>
                    <select
                      aria-label="فیلتر وضعیت"
                      value={state}
                      onChange={(e) => {
                        setHistory([]);
                        setS(e.target.value);
                      }}
                    >
                      <option value="">همه وضعیت‌ها</option>
                      <Options map={status} />
                    </select>
                  </div>
                )}
                <div className="line tabs">
                  {tabs.map((tab, i) => (
                    <button
                      key={tab}
                      className={filter === i ? "active" : ""}
                      onClick={() => {
                        setHistory([]);
                        choose(i);
                      }}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="scroll">
                {rows.map((t) => (
                  <button
                    className={
                      "item " + (selected?.id === t.id ? "selected" : "")
                    }
                    key={t.id}
                    onClick={() => pick(t.id)}
                  >
                    <div className="row">
                      <div className="line">
                        <Avatar name={t.customer} />
                        {t.customer}
                        {t.channel === "chat" && <MessageCircle />}
                      </div>
                      <time>{age(t.updated)}</time>
                    </div>
                    <strong>{t.subject}</strong>
                    <div className="row">
                      <div className="line">
                        <span className={"badge " + t.status}>
                          {status[t.status]}
                        </span>
                        <span className={t.priority + " priority"}>
                          {priorities[t.priority]}
                        </span>
                      </div>
                      <time>#{fa(t.id)}</time>
                    </div>
                  </button>
                ))}
                {!rows.length && (
                  <p className="empty">
                    {isLoading
                      ? "در حال دریافت…"
                      : error
                        ? "خطا در دریافت تیکت‌ها"
                        : "تیکتی پیدا نشد"}
                  </p>
                )}
              </div>
              {(queue?.next || history.length > 0) && (
                <div className="row pager">
                  <button
                    disabled={!history.length}
                    onClick={() => {
                      pick(0);
                      setHistory(history.slice(0, -1));
                    }}
                  >
                    قبلی
                  </button>
                  <small>صفحه {fa(history.length + 1)}</small>
                  <button
                    disabled={!queue?.next}
                    onClick={() => {
                      if (queue?.next) {
                        pick(0);
                        setHistory([...history, queue.next]);
                      }
                    }}
                  >
                    بعدی
                  </button>
                </div>
              )}
            </section>
            {selected ? (
              <Thread
                key={selected.id}
                id={selected.id}
                {...props}
                back={() => pick(0)}
              />
            ) : (
              <div className="empty">
                <Inbox size={40} />
                <p>صندوق خالی است</p>
              </div>
            )}
          </div>
        ) : page === 9 ? (
          <Security {...props} />
        ) : page === 8 ? (
          <Deliveries run={run} />
        ) : page === 7 ? (
          <Surveys run={run} />
        ) : page === 6 ? (
          <Automation {...props} />
        ) : (
          <Workspace key={page} {...props} page={page} />
        )}
      </div>
      {modal && (
        <Create
          message={message}
          {...props}
          close={() => show(false)}
          open={(id) => {
            show(false);
            navigate(0);
            pick(id);
          }}
        />
      )}
    </main>
  );
}
