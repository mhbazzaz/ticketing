import { FieldReport } from "./custom";
import { Dial } from "./channels";
import { Boards } from "./boards";
import {
  canEdit,
  ArticleForm,
  ArticleActions,
  articleData,
  CatalogTools,
  KnowledgeReport,
} from "./knowledge";
import { Modal, Confirm } from "./modal";
import { Plus } from "lucide-react";
import {
  FileText,
  Search,
  Layers,
  Users,
  Workflow,
  Pencil,
} from "lucide-react";
import type { Service } from "@desk/contracts";
import { Report } from "./operations";
import useSWR, { useSWRConfig } from "swr";
import { useEffect, useState } from "react";
import type { Article, Rule } from "@desk/contracts";
import { api, Avatar, Credentials, values, fa, status, Pager } from "./common";
import type { Props } from "./thread";
import type { User } from "@desk/contracts";
export function Workspace({
  categories,
  services,
  page,

  me,
  people,
  peopleLoading,
  servicesLoading,
  run,
  message,
}: Props & { page: number; message: string }) {
  const { mutate } = useSWRConfig();
  const [editingGuide, setGuide] = useState<Article>(),
    [portal, setPortal] = useState(0),
    [section, setSection] = useState(0);
  const { data: articles = [], isLoading: articlesLoading } = useSWR<Article[]>(
    page === 1 ? "articles?manage=1" : null,
    (k: string) => api<Article[]>(k),
  );
  const { data: rules = [] } = useSWR<Rule[]>(
    page === 4 ? "rules" : null,
    (k: string) => api<Rule[]>(k),
  );
  const [q, set] = useState("");
  const [term, setTerm] = useState("");
  const [role, setRole] = useState("");
  const [dirPage, setDirPage] = useState(1);
  const dirSize = 8;
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = q.trim();
      setTerm((prev) => {
        if (prev !== next) setDirPage(1);
        return next;
      });
    }, 220);
    return () => clearTimeout(timer);
  }, [q]);
  const directoryKey =
    page === 2
      ? "people?page=" +
        dirPage +
        "&size=" +
        dirSize +
        (term ? "&q=" + encodeURIComponent(term) : "") +
        (role ? "&role=" + role : "")
      : null;
  const { data: directory, isLoading: directoryLoading } = useSWR<{
    items: User[];
    total: number;
    page: number;
    size: number;
  }>(directoryKey, (k: string) =>
    api<{
      items: User[];
      total: number;
      page: number;
      size: number;
    }>(k),
  );
  const admin = me.role === "admin";
  type Stats = {
    total: number;
    active: number;
    late: number;
    missed: number;
    delayed: number;
    satisfaction: number | null;
    statuses?: Record<string, number>;
    workload?: Record<string, number>;
  };
  const { data: stats, error: statsError } = useSWR<Stats>(
    page === 3 ? "reports/dashboard" : null,
    (k: string) => api<Stats>(k),
    { refreshInterval: 60000 },
  );
  const metrics = {
    "کل تیکت‌ها": stats ? fa(stats.total) : "…",
    "در دست پیگیری": stats ? fa(stats.active) : "…",
    "عبور از مهلت پاسخ": stats ? fa(stats.late) : "…",
    "تأخیر در پاسخ بعدی": stats ? fa(stats.missed) : "…",
    "تأخیر در حل": stats ? fa(stats.delayed) : "…",
    "میانگین رضایت از ۵": stats?.satisfaction ? fa(stats.satisfaction) : "—",
  };
  const staff = people.filter((p) => p.role !== "customer");
  const maxLoad = Math.max(1, ...Object.values(stats?.workload ?? {}));
  const matches = (value: string) =>
    value.toLowerCase().includes(q.trim().toLowerCase());
  const results = directory?.items ?? [];
  const directoryTotal = directory?.total ?? 0;
  const directoryPages = Math.max(1, Math.ceil(directoryTotal / dirSize));
  const roles = [
    ["", "همه"],
    ["customer", "مشتری"],
    ["agent", "کارشناس"],
    ["admin", "مدیر"],
  ] as const;
  const guides = articles.filter(
    (a) =>
      (!portal || a.portal === portal) &&
      (!section || a.section === section) &&
      matches([a.title, a.category, a.body, ...a.tags].join(" ")),
  );
  const path =
    page === 1
      ? "articles"
      : page === 2
        ? "agents"
        : page === 5
          ? "services"
          : "rules";
  const [editing, setEditing] = useState(false);
  const [serviceEdit, setServiceEdit] = useState<Service | null>(null);
  const [saving, setSaving] = useState(false);
  const editorTitle =
    page === 1
      ? "انتشار مقاله"
      : page === 2
        ? "افزودن کارشناس"
        : page === 5
          ? serviceEdit
            ? "ویرایش خدمت"
            : "افزودن خدمت"
          : "تعریف یا تغییر قانون";
  const close = () => {
    setEditing(false);
    setGuide(undefined);
    setServiceEdit(null);
  };
  const listedServices = services.filter((s) =>
    matches(s.category + " " + s.description + " " + s.field),
  );
  function remove(key: string | number) {
    run(async () => {
      await api(path + "/" + encodeURIComponent(key), undefined, "DELETE");
      await mutate(path);
      if (page === 1)
        await mutate(
          (k) =>
            typeof k === "string" &&
            (k.startsWith("articles") || k.startsWith("knowledge/reply/")),
        );
      if (page === 5) await mutate("services");
    });
  }
  return (
    <section className="workspace stack" data-page={page}>
      {page === 3 ? (
        <>
          <h2>
            نمای کلی <small>همهٔ بازه‌ها</small>
          </h2>
          {statsError ? (
            <p role="alert">دریافت آمار ممکن نشد</p>
          ) : (
            <>
              <div className="metrics">
                {Object.entries(metrics).map(([k, v]) => (
                  <div key={k}>
                    {k}
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              <div className="charts">
                <section>
                  <h2>وضعیت تیکت‌ها</h2>
                  {Object.entries(status).map(([k, v]) => {
                    const n = stats?.statuses?.[k] ?? 0;
                    return (
                      <div key={k} className="bar" data-status={k}>
                        <span>{v}</span>
                        <progress
                          aria-label={v}
                          value={n}
                          max={stats?.total || 1}
                        />
                        <b>{fa(n)}</b>
                      </div>
                    );
                  })}
                </section>
                <section>
                  <h2>
                    بار کاری کارشناسان <small>تیکت فعال</small>
                  </h2>
                  {staff.map((p) => (
                    <div className="bar workload" key={p.id}>
                      <span className="line">
                        <Avatar name={p.name} />
                        <bdi>{p.name}</bdi>
                      </span>
                      <progress
                        aria-label={p.name}
                        value={stats?.workload?.[p.id] ?? 0}
                        max={maxLoad}
                      />
                      <b>{fa(stats?.workload?.[p.id] ?? 0)}</b>
                    </div>
                  ))}
                </section>
              </div>
            </>
          )}
          <section className="breakdown">
            <Report />
          </section>
          <Boards {...{ run, me, people, categories }} />
          {(admin || me.permissions?.includes("tickets")) && <FieldReport />}
          <KnowledgeReport />
        </>
      ) : (
        <>
          {page === 1 && (
            <CatalogTools
              {...{ admin, run, portal, setPortal, section, setSection }}
            />
          )}
          <div className="workspace-tools">
            {(admin || (page === 1 && canEdit(me))) && (
              <div className="editor-bar">
                <button
                  className="primary"
                  onClick={() => {
                    setServiceEdit(null);
                    setEditing(true);
                  }}
                >
                  <Plus />
                  {page === 5 ? "افزودن خدمت" : editorTitle}
                </button>
                {editing && (
                  <Modal title={editorTitle} close={close} busy={saving}>
                    <form
                      key={serviceEdit?.category ?? "new"}
                      className="modal-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const data = values(form);
                        run(async () => {
                          setSaving(true);
                          try {
                            await api(
                              page === 5 && serviceEdit
                                ? "services/" +
                                    encodeURIComponent(serviceEdit.category)
                                : path,
                              page === 4
                                ? {
                                    ...data,
                                    calendar: !!data.calendar,
                                    agent: Number(data.agent),
                                    hours: Number(data.hours),
                                    followup: Number(data.followup),
                                    resolution: Number(data.resolution),
                                  }
                                : page === 1
                                  ? await articleData(form)
                                  : data,
                              page === 5 && serviceEdit ? "PATCH" : "POST",
                            );
                            close();
                            if (page === 1)
                              await mutate(
                                (k) =>
                                  typeof k === "string" &&
                                  (k.startsWith("articles") ||
                                    k.startsWith("knowledge/reply/")),
                              );
                            await mutate(page === 2 ? "people" : path);
                            if (page === 2) {
                              await mutate("people?scope=staff");
                              await mutate(
                                (k) =>
                                  typeof k === "string" &&
                                  k.startsWith("people?page="),
                              );
                            }
                            if (page === 5) await mutate("services");
                          } finally {
                            setSaving(false);
                          }
                        });
                      }}
                    >
                      <div className="modal-body stack">
                        {page !== 2 && page !== 5 && (
                          <label>
                            دسته‌بندی
                            <select
                              name="category"
                              defaultValue={editingGuide?.category}
                            >
                              {categories.map((c) => (
                                <option key={c}>{c}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        {page === 1 ? (
                          <ArticleForm article={editingGuide} me={me} />
                        ) : page === 5 ? (
                          <>
                            <label>
                              نام خدمت
                              <input
                                name="category"
                                required
                                minLength={2}
                                defaultValue={serviceEdit?.category}
                              />
                            </label>
                            <label>
                              توضیح
                              <input
                                name="description"
                                required
                                minLength={2}
                                defaultValue={serviceEdit?.description}
                              />
                            </label>
                            <label>
                              عنوان فیلد الزامی در فرم تیکت (اختیاری)
                              <input
                                name="field"
                                defaultValue={serviceEdit?.field}
                              />
                            </label>
                          </>
                        ) : page === 2 ? (
                          <Credentials name />
                        ) : (
                          <>
                            <label>
                              کارشناس
                              <select name="agent">
                                {people
                                  .filter((p) => p.role !== "customer")
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <label className="check">
                              <input type="checkbox" name="calendar" />
                              فقط ساعت کاری (شنبه تا چهارشنبه، ۹ تا ۱۷ تهران)
                            </label>
                            <div className="field-grid">
                              <label>
                                اولین پاسخ (ساعت)
                                <input
                                  required
                                  type="number"
                                  min="1"
                                  max="720"
                                  name="hours"
                                />
                              </label>
                              <label>
                                پاسخ بعدی (ساعت)
                                <input
                                  required
                                  type="number"
                                  name="followup"
                                  min="1"
                                  max="720"
                                  defaultValue={8}
                                />
                              </label>
                              <label>
                                حل (ساعت)
                                <input
                                  required
                                  type="number"
                                  name="resolution"
                                  min="1"
                                  max="8760"
                                  defaultValue={72}
                                />
                              </label>
                            </div>
                          </>
                        )}
                      </div>
                      {message && (
                        <p role="alert" className="late">
                          {message}
                        </p>
                      )}
                      <footer>
                        <button type="button" onClick={close} disabled={saving}>
                          انصراف
                        </button>
                        <button disabled={saving} className="primary">
                          {saving ? "در حال ذخیره…" : "ذخیره"}
                        </button>
                      </footer>
                    </form>
                  </Modal>
                )}
              </div>
            )}
            {page !== 4 && (
              <label className="search directory">
                <Search />
                <input
                  aria-label="جستجو"
                  placeholder={
                    page === 1
                      ? "عنوان، دسته یا متن"
                      : page === 5
                        ? "نام یا توضیح خدمت"
                        : "نام یا ایمیل"
                  }
                  value={q}
                  onChange={(e) => set(e.target.value)}
                />
                <small>
                  {(page === 1 && articlesLoading) ||
                  (page === 2 && directoryLoading) ||
                  (page === 5 && servicesLoading)
                    ? "…"
                    : fa(
                        page === 1
                          ? guides.length
                          : page === 5
                            ? listedServices.length
                            : directoryTotal,
                      )}{" "}
                  {page === 1 ? "مقاله" : page === 5 ? "خدمت" : "نفر"}
                </small>
              </label>
            )}
          </div>
          {page === 2 && (
            <div className="role-filters" role="group" aria-label="نقش مخاطب">
              {roles.map(([value, label]) => (
                <button
                  key={value || "all"}
                  type="button"
                  aria-pressed={role === value}
                  onClick={() => {
                    setRole(value);
                    setDirPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {page === 1 ? (
            articlesLoading && !guides.length ? (
              <div className="blank">
                <FileText />
                <h2>در حال دریافت مقاله‌ها…</h2>
              </div>
            ) : !guides.length ? (
              <div className="blank">
                <FileText />
                <h2>{q ? "مقاله‌ای پیدا نشد" : "هنوز مقاله‌ای منتشر نشده"}</h2>
                <p>
                  {q
                    ? "عبارت دیگری جستجو کنید."
                    : "اولین مقاله را منتشر کنید تا هنگام ثبت تیکت دیده شود."}
                </p>
              </div>
            ) : (
              guides.map((a) => (
                <details className="guide" key={a.id}>
                  <summary>
                    <FileText />
                    <bdi>{a.title}</bdi>
                    <small>{a.category}</small>
                  </summary>
                  <ArticleActions
                    a={a}
                    me={me}
                    run={run}
                    edit={() => {
                      setGuide(a);
                      setEditing(true);
                    }}
                  />
                  {admin && (
                    <Confirm
                      title="حذف مقاله"
                      description={`مقالهٔ «${a.title}» حذف شود؟`}
                      action="حذف"
                      onConfirm={() => remove(a.id)}
                    />
                  )}
                </details>
              ))
            )
          ) : page === 2 ? (
            directoryLoading && !results.length ? (
              <div className="blank">
                <Users />
                <h2>در حال دریافت مخاطبان…</h2>
              </div>
            ) : !results.length ? (
              <div className="blank">
                <Users />
                <h2>
                  {q || role ? "مخاطبی پیدا نشد" : "هنوز مخاطبی ثبت نشده"}
                </h2>
                <p>
                  {q || role
                    ? "نام، ایمیل یا نقش دیگری را امتحان کنید."
                    : "کارشناس یا مشتری پس از ثبت در این فهرست دیده می‌شود."}
                </p>
              </div>
            ) : (
              <>
              <div className="directory-list">
                {results.map((p) => (
                  <article className="person" key={p.id}>
                    <Avatar name={p.name} />
                    <div className="person-id">
                      <div className="person-head">
                        <bdi className="person-name">{p.name}</bdi>
                        <span className={"role role-" + p.role}>
                          {
                            {
                              customer: "مشتری",
                              agent: "کارشناس",
                              admin: "مدیر",
                            }[p.role]
                          }
                        </span>
                      </div>
                      <bdi className="person-email" dir="ltr">
                        {p.email}
                      </bdi>
                    </div>
                    {p.role === "customer" &&
                    (admin || me.permissions?.includes("tickets")) ? (
                      <Dial run={run} person={p.id} admin={admin} />
                    ) : (
                      <span className="person-slot" />
                    )}
                  </article>
                ))}
              </div>
              <Pager
                page={dirPage}
                pages={directoryPages}
                onPage={setDirPage}
                label="صفحه‌بندی مخاطبان"
              />
              </>
            )
          ) : page === 5 ? (
            servicesLoading && !listedServices.length ? (
              <div className="blank">
                <Layers />
                <h2>در حال دریافت خدمات…</h2>
              </div>
            ) : !listedServices.length ? (
              <div className="blank">
                <Layers />
                <h2>{q ? "خدمتی پیدا نشد" : "هنوز خدمتی ثبت نشده"}</h2>
                <p>
                  {q
                    ? "نام یا توضیح دیگری جستجو کنید."
                    : "اولین خدمت را اضافه کنید تا در فرم تیکت دیده شود."}
                </p>
              </div>
            ) : (
              listedServices.map((s) => (
                <div className="service line" key={s.category}>
                  <Layers />
                  <div className="service-copy">
                    <b>{s.category}</b>
                    <span>{s.description}</span>
                    {s.field && <small>فیلد الزامی: {s.field}</small>}
                  </div>
                  {admin && (
                    <div className="service-actions">
                      <button
                        type="button"
                        aria-label={"ویرایش " + s.category}
                        onClick={() => {
                          setServiceEdit(s);
                          setEditing(true);
                        }}
                      >
                        <Pencil />
                        ویرایش
                      </button>
                      <Confirm
                        title="حذف خدمت"
                        description={`خدمت «${s.category}» حذف شود؟ اگر در تیکتی استفاده شده باشد، حذف انجام نمی‌شود.`}
                        action="حذف"
                        onConfirm={() => remove(s.category)}
                      />
                    </div>
                  )}
                </div>
              ))
            )
          ) : rules.length ? (
            rules.map((r) => (
              <div className="row" key={r.category}>
                {r.category} · {people.find((p) => p.id === r.agent)?.name} ·
                پاسخ اول {fa(r.hours)}، بعدی {fa(r.followup)}، حل{" "}
                {fa(r.resolution)} ساعت {r.calendar ? "کاری" : "پیوسته"}
                <Confirm
                  title="حذف قانون"
                  description={`قانون ارجاع «${r.category}» حذف شود؟`}
                  action="حذف"
                  onConfirm={() => remove(r.category)}
                />
              </div>
            ))
          ) : (
            <div className="blank">
              <Workflow />
              <h2>هنوز قانونی تعریف نشده است</h2>
              <p>برای هر خدمت، کارشناس مسئول و مهلت پاسخ را مشخص کنید.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
