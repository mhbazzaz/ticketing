"use client";
import { useLayout, Calendar, Extensions } from "./custom";
import { PanelsTopLeft } from "lucide-react";
import { Channels, Caller } from "./channels";
import { useState, useRef, useEffect } from "react";
import { Structure } from "./organization";
import type { Tag } from "@desk/contracts";
import { Building2 } from "lucide-react";
import { Tools, Notices } from "./ticket-tools";
import { Views, Pinned, columns, type FilterSet } from "./views";
import { BrandingEffects, CustomerHome, PortalSettings } from "./portal";
import { House, Palette, MessagesSquare } from "lucide-react";
import { Security } from "./security";
import { Surveys } from "./surveys";
import { Automation, Deliveries } from "./operations";
import useSWR, { useSWRConfig } from "swr";
import {
  CalendarDays,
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
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { ThemeToggle } from "./theme";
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
  "ساختار و فرم‌ها",
  "پاسخ‌های آماده",
  "خانه پشتیبانی",
  "مدیریت پرتال",
  "گفتگو و تماس",
  "تقویم تیم",
  "سفارشی‌سازی",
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
  Building2,
  MessagesSquare,
  House,
  Palette,
  MessageCircle,
  CalendarDays,
  PanelsTopLeft,
];
const navGroups: Record<number, string> = {
  12: "کار روزانه",
  0: "کار روزانه",
  1: "کار روزانه",
  2: "کار روزانه",
  3: "کار روزانه",
  14: "کار روزانه",
  15: "کار روزانه",
  4: "عملیات",
  5: "عملیات",
  6: "عملیات",
  7: "عملیات",
  8: "عملیات",
  11: "عملیات",
  9: "مدیریت",
  10: "مدیریت",
  13: "مدیریت",
  16: "مدیریت",
};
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
      <BrandingEffects />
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
  const [drafts, setDrafts] = useState<Map<string, string>>(() => new Map());
  function saveDraft(key: string, value: string, submitted?: string) {
    setDrafts((previous) => {
      if (submitted !== undefined && previous.get(key) !== submitted)
        return previous;
      const next = new Map(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  }
  const agent = me.role !== "customer";
  const canRead = me.role !== "agent" || !!me.permissions?.includes("tickets");
  const [tag, setTag] = useState("");
  const { data: tags = [] } = useSWR<Tag[]>(
    agent && canRead ? "tags" : null,
    (k: string) => api<Tag[]>(k),
  );
  const [special, mode] = useState<{
    kind?: "complaint" | "purchase";
    category?: string;
  }>({});
  const [page, go] = useState(!agent ? 12 : canRead ? 0 : 1),
    [query, search] = useState(""),
    [filter, choose] = useState(0),
    [key, pick] = useState(0),
    [modal, show] = useState(false),
    [menu, toggle] = useState(false),
    [priority, setP] = useState(""),
    [state, setS] = useState(""),
    [filters, expand] = useState(false),
    [railClosed, setRailClosed] = useState(false);
  useEffect(() => {
    setRailClosed(localStorage.getItem("desk-rail") === "closed");
  }, []);
  function toggleRail() {
    setRailClosed((closed) => {
      localStorage.setItem("desk-rail", closed ? "open" : "closed");
      return !closed;
    });
  }
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    sidebar.current
      ?.querySelector<HTMLButtonElement>('nav [aria-current="page"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [page, menu, railClosed]);
  useEffect(() => {
    if (!menu) return;
    const desktop = window.matchMedia("(min-width:1121px)");
    const close = () => toggle(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        menuButton.current?.focus();
      }
    };
    desktop.addEventListener("change", close);
    window.addEventListener("keydown", escape);
    sidebar.current?.querySelector<HTMLButtonElement>("nav .current")?.focus();
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const { data: people = [], isLoading: peopleLoading } = useSWR<User[]>(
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
  const [extra, setExtra] = useState<FilterSet>({});
  const [shown, display] = useState(Object.keys(columns));
  function apply(
    {
      tag = "",
      priority = "",
      status = "",
      view = "",
      q = "",
      take,
      cursor,
      ...more
    }: FilterSet,
    cols: string[],
  ) {
    setHistory([]);
    pick(0);
    setTag(tag);
    setP(priority);
    setS(status);
    choose(Math.max(0, ["all", "mine", "unassigned", "overdue"].indexOf(view)));
    search(q);
    setTerm(q);
    setExtra(more);
    display(cols);
  }
  const params = new URLSearchParams({
    ...extra,
    view: (agent
      ? ["all", "mine", "unassigned", "overdue"]
      : ["all", "active", "finished"])[filter],
    q: term,
  });
  if (tag) params.set("tag", tag);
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
      if (e.data.startsWith("view:")) {
        if (Number(e.data.slice(5)) === current.current)
          void revalidate("viewing/" + current.current);
        return;
      }
      changed ||= Number(e.data) === current.current;
      if (!wake)
        wake = setTimeout(() => {
          wake = undefined;
          void reload();
          void refreshCount();
          void revalidate("notices");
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
  const { data: services = [], isLoading: servicesLoading } = useSWR<Service[]>(
    "services",
    (k: string) => api<Service[]>(k),
  );
  const categories = services.length
    ? services.map((s) => s.category)
    : defaults;
  const { data: layout } = useLayout();
  const nav = pages.map((title, i) => ({
    i,
    title: layout?.menu.find((x) => x.section === i)?.label ?? title,
    position: layout?.menu.find((x) => x.section === i)?.position ?? i,
    hidden: layout?.menu.find((x) => x.section === i)?.hidden,
  }));
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!e.altKey || !canRead || document.querySelector("dialog[open]"))
        return;
      if (e.code === "KeyN") {
        mode({});
        show(true);
      } else if (e.code === "KeyS") {
        if (page !== 0) navigate(0);
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>(".search input")?.focus(),
        );
      } else if (e.code === "KeyR")
        document
          .querySelector<HTMLTextAreaElement>(".compose textarea")
          ?.focus();
      else if (e.code === "KeyJ" && page === 0 && rows.length)
        pick(
          rows[(rows.findIndex((t) => t.id === selected?.id) + 1) % rows.length]
            .id,
        );
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  const props = {
    me,
    people,
    peopleLoading,
    refresh,
    run,
    categories,
    services,
    servicesLoading,
  };
  function navigate(index: number) {
    go(index);
    setExtra({});
    display(Object.keys(columns));
    setTag("");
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
    <main className={"shell" + (railClosed ? " rail-closed" : "")}>
      <a className="skip" href="#content">
        رفتن به محتوا
      </a>
      {menu && (
        <button
          className="shade"
          aria-label="بستن منو"
          onClick={() => toggle(false)}
        />
      )}
      <aside ref={sidebar} id="navigation" className={menu ? "visible" : ""}>
        <Logo />
        <button
          className="primary"
          disabled={!canRead}
          aria-label="تیکت جدید"
          onClick={() => {
            toggle(false);
            mode({});
            show(true);
          }}
        >
          <Plus />
          <span className="nav-label">تیکت جدید</span>
        </button>
        <nav aria-label="بخش‌ها">
          {["کار روزانه", "عملیات", "مدیریت"].map((group) => {
            const items = nav
              .filter((x) => !x.hidden && navGroups[x.i] === group)
              .sort((a, b) => a.position - b.position)
              .filter(
                ({ i }) =>
                  (i === 12 && !agent) ||
                  i === 1 ||
                  (i === 0 && canRead) ||
                  i === 9 ||
                  (agent &&
                    ((i === 15 && canRead) ||
                      (i === 16 && me.permissions?.includes("modules")) ||
                      i === 2 ||
                      (i === 3 && me.permissions?.includes("reports")) ||
                      (i === 14 &&
                        canRead &&
                        me.permissions?.includes("chat")) ||
                      (i === 11 && me.permissions?.includes("macros")) ||
                      (i === 7 && me.permissions?.includes("surveys")))) ||
                  (i !== 12 && me.role === "admin"),
              );
            if (!items.length) return null;
            return (
              <div
                key={group}
                className={
                  "nav-block" + (group === "مدیریت" ? " nav-admin" : "")
                }
                role="group"
                aria-label={group}
              >
                <p className="nav-group">{group}</p>
                {items.map(({ title, i }) => {
                  const Icon = icons[i];
                  return (
                    <button
                      key={i}
                      aria-current={page === i ? "page" : undefined}
                      className={page === i ? "current" : ""}
                      onClick={() => navigate(i)}
                      aria-label={title}
                      title={title}
                    >
                      <Icon />
                      <span className="nav-label">{title}</span>
                      {i === 0 && <b>{fa(active?.count ?? 0)}</b>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="profile line">
          <Avatar name={me.name} />
          <div className="nav-label">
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
        id="content"
        tabIndex={-1}
        className={
          "content " + (page === 0 && key && selected ? "reading" : "")
        }
      >
        <div className="top row">
          <div className="line">
            <button
              className="menu"
              ref={menuButton}
              aria-controls="navigation"
              aria-expanded={menu}
              aria-label="منو"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <h1>{nav[page].title}</h1>
          </div>
          <div className="line">
            <button
              className="rail-toggle"
              aria-controls="navigation"
              aria-expanded={!railClosed}
              aria-label={
                railClosed ? "گسترش نوار کناری" : "جمع کردن نوار کناری"
              }
              onClick={toggleRail}
            >
              {railClosed ? <PanelRightOpen /> : <PanelRightClose />}
            </button>
            {canRead && (
              <Notices
                run={run}
                me={me}
                openTicket={(id) => {
                  navigate(0);
                  search("#" + id);
                  setTerm("#" + id);
                  pick(id);
                }}
              />
            )}
            {agent && canRead && (
              <Caller
                open={(id) => {
                  navigate(0);
                  search("#" + id);
                  setTerm("#" + id);
                  pick(id);
                }}
              />
            )}
            <ThemeToggle />
            {canRead && (
              <button
                className="mobile-new primary"
                onClick={() => {
                  mode({});
                  show(true);
                }}
                aria-label="ایجاد تیکت"
              >
                <Plus />
              </button>
            )}
            <time className="today">
              <CalendarDays />
              {new Date().toLocaleDateString("fa-IR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </time>
            <button
              aria-label="تازه‌سازی"
              onClick={() => {
                void revalidate((k) => typeof k === "string" && k !== "me");
                void revalidate("me");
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
                    className={
                      filters ||
                      priority ||
                      state ||
                      tag ||
                      Object.keys(extra).length
                        ? "current"
                        : ""
                    }
                    aria-label="فیلترها"
                    aria-expanded={filters}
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
                    {(tags.length > 0 || tag) && (
                      <select
                        aria-label="فیلتر برچسب"
                        value={tag}
                        onChange={(e) => {
                          setHistory([]);
                          setTag(e.target.value);
                        }}
                      >
                        <option value="">همه برچسب‌ها</option>
                        {tags.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {agent && (
                      <Views
                        {...props}
                        apply={apply}
                        current={{ ...Object.fromEntries(params), q: query }}
                        showColumns={shown}
                      />
                    )}
                  </div>
                )}
                {agent && <Pinned apply={apply} />}
                <div className="line tabs">
                  {tabs.map((tab, i) => (
                    <button
                      key={tab}
                      aria-pressed={filter === i}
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
                    aria-current={selected?.id === t.id ? "true" : undefined}
                    onClick={() => pick(t.id)}
                  >
                    <Avatar name={t.customer} />
                    <div className="ticket-summary">
                      <div className="row">
                        {shown.includes("customer") && <bdi>{t.customer}</bdi>}
                        {t.channel === "chat" && <MessageCircle />}
                        {shown.includes("time") && (
                          <time>{age(t.updated)}</time>
                        )}
                      </div>
                      <strong>
                        <bdi>{t.subject}</bdi>
                      </strong>
                      <div className="line">
                        {shown.includes("status") && (
                          <span className={"badge " + t.status}>
                            {status[t.status]}
                          </span>
                        )}
                        {shown.includes("priority") && (
                          <span className={"priority " + t.priority}>
                            {priorities[t.priority]}
                          </span>
                        )}
                        {shown.includes("number") && (
                          <bdi dir="ltr" className="ticket-id">
                            #{fa(t.id)}
                          </bdi>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
                {!rows.length && (
                  <div className="empty">
                    <p>
                      {isLoading
                        ? "در حال دریافت…"
                        : error
                          ? "خطا در دریافت تیکت‌ها"
                          : "تیکتی پیدا نشد"}
                    </p>
                    {!isLoading && !error && (
                      <small>
                        صف یا فیلتر را عوض کنید، یا تیکت جدید بسازید.
                      </small>
                    )}
                  </div>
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
                drafts={drafts}
                saveDraft={saveDraft}
                id={selected.id}
                {...props}
                back={() => pick(0)}
              />
            ) : (
              <div className="empty">
                <Inbox size={40} />
                <p>صندوق خالی است</p>
                <small>یک تیکت از صف انتخاب کنید یا تیکت جدید بسازید.</small>
              </div>
            )}
          </div>
        ) : page === 12 ? (
          <CustomerHome
            create={(kind, category) => {
              mode({ kind, category });
              show(true);
            }}
            inbox={(id) => {
              navigate(0);
              if (id) {
                search("#" + id);
                setTerm("#" + id);
                pick(id);
              }
            }}
          />
        ) : page === 15 ? (
          <Calendar
            people={people}
            open={(id) => {
              navigate(0);
              search("#" + id);
              setTerm("#" + id);
              pick(id);
            }}
          />
        ) : page === 16 ? (
          <Extensions {...{ run, me, pages, categories }} />
        ) : page === 14 ? (
          <Channels
            {...props}
            open={(id) => {
              navigate(0);
              search("#" + id);
              setTerm("#" + id);
              pick(id);
            }}
          />
        ) : page === 13 && me.role === "admin" ? (
          <PortalSettings {...props} />
        ) : page === 11 ? (
          <Tools {...props} />
        ) : page === 10 && me.role === "admin" ? (
          <Structure {...props} />
        ) : page === 9 ? (
          <Security {...props} />
        ) : page === 8 ? (
          <Deliveries run={run} />
        ) : page === 7 ? (
          <Surveys run={run} />
        ) : page === 6 ? (
          <Automation {...props} />
        ) : (
          <Workspace message={message} key={page} {...props} page={page} />
        )}
      </div>
      {modal && (
        <Create
          message={message}
          {...props}
          kind={special.kind}
          categories={special.category ? [special.category] : categories}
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
