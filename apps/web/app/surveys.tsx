import { Confirm } from "./modal";
import { useState } from "react";
import useSWR from "swr";
import { api, Run, fa, values } from "./common";
import type { Question, SurveyResult } from "@desk/contracts";
import { csv } from "./export";
import { date } from "./common";
import { JalaliDate } from "./jalali-date";
type Survey = {
  id: number;
  title: string;
  questions: Question[];
  active: boolean;
};
function useSurveys() {
  return useSWR<Survey[]>("surveys", (k: string) => api<Survey[]>(k));
}
function Results({ s }: { s: Survey }) {
  const { data = [] } = useSWR<SurveyResult[]>("surveys/" + s.id, api);
  const [f, set] = useState<Record<string, string>>({});
  const rows = data.filter((a) => {
    const day = new Date(a.created).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tehran",
    });
    return (
      (!f.from || day >= f.from) &&
      (!f.to || day <= f.to) &&
      (!f.agent || a.agent === f.agent) &&
      (!f.category || a.category === f.category)
    );
  });
  const avg = (list: number[]) =>
    list.length ? fa(list.reduce((a, b) => a + b, 0) / list.length) : "—";
  return (
    <div className="stack">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          set(values(e.currentTarget));
        }}
      >
        <JalaliDate name="from" label="از" />
        <JalaliDate name="to" label="تا" />
        {(["agent", "category"] as const).map((key) => (
          <select
            name={key}
            key={key}
            aria-label={key === "agent" ? "کارشناس" : "خدمت"}
          >
            <option value="">
              {key === "agent" ? "همه کارشناسان" : "همه خدمات"}
            </option>
            {Array.from(new Set(data.map((a) => a[key]))).map(
              (v) => v && <option key={v}>{v}</option>,
            )}
          </select>
        ))}
        <button>اعمال فیلتر</button>
      </form>
      {!rows.length ? (
        "پاسخی یافت نشد"
      ) : (
        <>
          <strong>
            میانگین امتیاز کل{" "}
            {avg(
              rows.filter((a) => a.score !== null).map((a) => Number(a.score)),
            )}
          </strong>
          {s.questions.map((q, i) => {
            const list = rows
              .flatMap((a) => [a.answers[i]].flat())
              .filter((v) => v !== null);
            return (
              <div key={i}>
                {q.label} · {fa(list.length)} انتخاب
                {["rating", "nps"].includes(q.type) &&
                  " · میانگین " + avg(list.map(Number))}
                {q.type !== "text" &&
                  Array.from(new Set(list)).map((v) => (
                    <span key={String(v)}>
                      {" "}
                      · {v} ({fa(list.filter((x) => x === v).length)})
                    </span>
                  ))}
              </div>
            );
          })}
          <button
            onClick={() =>
              csv("survey", [
                [
                  "ticket",
                  "date",
                  "agent",
                  "service",
                  "source",
                  "score",
                  ...s.questions.map((q) => q.label),
                ],
                ...rows.map((r) => [
                  r.ticket,
                  r.created,
                  r.agent,
                  r.category,
                  r.source,
                  r.score,
                  ...r.answers,
                ]),
              ])
            }
          >
            خروجی پاسخ‌ها
          </button>
          {rows.map((a) => (
            <p key={a.ticket}>
              تیکت {fa(a.ticket)} · {date(a.created)} ·{" "}
              {a.source === "phone" ? "تلفنی" : "پرتال"} ·{" "}
              {a.answers.join(" / ")} · امتیاز {a.score ?? "—"}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
function Inputs({ questions }: { questions: Question[] }) {
  return (
    <>
      {questions.map((q, i) => {
        const options =
          q.options ??
          (q.type === "yesno"
            ? ["بله", "خیر"]
            : q.type === "rating"
              ? ["1", "2", "3", "4", "5"]
              : Array.from({ length: 11 }, (_, n) => String(n)));
        const attr = { name: String(i), required: q.required !== false };
        return (
          <label key={i}>
            {q.label}
            {attr.required ? " *" : ""}
            {q.type === "text" ? (
              <textarea {...attr} maxLength={1000} />
            ) : (
              <select {...attr} multiple={q.type === "multi"}>
                {q.type !== "multi" && <option value="">انتخاب پاسخ</option>}
                {options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </label>
        );
      })}
    </>
  );
}
export function Surveys({ run }: { run: Run }) {
  const { data = [], mutate } = useSurveys();
  const [types, set] = useState<Question[]>([{ type: "rating", label: "" }]);
  const [preview, show] = useState(false);
  function patch(i: number, change: Partial<Question>) {
    set(types.map((q, j) => (i === j ? { ...q, ...change } : q)));
  }

  return (
    <section className="workspace stack settings surveys">
      <h2>طراحی نظرسنجی</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            d = values(form);
          run(async () => {
            await api("surveys", {
              title: d.title,
              questions: types,
            });
            form.reset();
            set([{ type: "rating", label: "" }]);
            show(false);
            await mutate();
          });
        }}
      >
        <label>
          عنوان نظرسنجی
          <input required minLength={2} name="title" />
        </label>
        {types.map(({ type, label, options, required, scores }, i) => (
          <div className="stack question" key={i}>
            <div className="row">
              <label>
                پرسش {fa(i + 1)}
                <input
                  required
                  minLength={2}
                  name={"q" + i}
                  value={label}
                  onChange={(e) => patch(i, { label: e.target.value })}
                />
              </label>
              <label>
                نوع پاسخ
                <select
                  value={type}
                  onChange={(e) =>
                    patch(i, {
                      type: e.target.value,
                      options: undefined,
                      scores: undefined,
                    })
                  }
                >
                  <option value="rating">امتیاز ۱ تا ۵</option>
                  <option value="choice">تک‌انتخابی</option>
                  <option value="multi">چندانتخابی</option>
                  <option value="yesno">بله یا خیر</option>
                  <option value="nps">شاخص توصیه (۰ تا ۱۰)</option>
                  <option value="text">متن آزاد</option>
                </select>
              </label>
            </div>
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={required !== false}
                  onChange={(e) => patch(i, { required: e.target.checked })}
                />
                ضروری
              </label>
              <button
                type="button"
                disabled={!i}
                onClick={() => {
                  const copy = [...types];
                  copy.splice(i - 1, 0, ...copy.splice(i, 1));
                  set(copy);
                }}
              >
                انتقال به بالا
              </button>
            </div>
            {["choice", "multi"].includes(type) && (
              <>
                <label>
                  گزینه‌ها را با «،» جدا کنید
                  <input
                    value={options?.join("،") ?? ""}
                    onChange={(e) =>
                      patch(i, { options: e.target.value.split(/[،,]/) })
                    }
                    required
                    placeholder="بله، خیر"
                  />
                </label>
                <label>
                  امتیازها به ترتیب (اختیاری)
                  <input
                    dir="ltr"
                    key={types.indexOf(types[i]) + "-" + types.length}
                    defaultValue={scores?.join(",")}
                    onBlur={(e) =>
                      patch(i, {
                        scores: e.target.value
                          ? e.target.value.split(/[،,]/).map(Number)
                          : undefined,
                      })
                    }
                  />
                </label>
              </>
            )}
          </div>
        ))}
        <div className="row">
          <button
            type="button"
            disabled={types.length >= 20}
            onClick={() => set([...types, { type: "text", label: "" }])}
          >
            افزودن پرسش
          </button>
          <button
            type="button"
            disabled={types.length === 1}
            onClick={() => set(types.slice(0, -1))}
          >
            حذف آخرین پرسش
          </button>
          <button type="button" onClick={() => show(!preview)}>
            پیش‌نمایش
          </button>
          <button className="primary">انتشار</button>
        </div>
      </form>
      {preview && (
        <div className="stack question">
          <Inputs questions={types} />
        </div>
      )}
      {data.map((s) => (
        <details key={s.id}>
          <summary>
            {s.title} · {s.active ? "فعال" : "پایان‌یافته"}
          </summary>
          <p>{s.questions.map((q) => q.label).join(" / ")}</p>
          <Results s={s} />
          {s.active && (
            <Confirm
              action="پایان نظرسنجی"
              title="پایان نظرسنجی"
              description={`ثبت پاسخ جدید برای «${s.title}» متوقف شود؟`}
              onConfirm={() =>
                run(async () => {
                  await api("surveys/" + s.id, undefined, "DELETE");
                  await mutate();
                })
              }
            />
          )}
        </details>
      ))}
    </section>
  );
}
export function Feedback({
  ticket,
  run,
  phone,
}: {
  ticket: number;
  run: Run;
  phone: boolean;
}) {
  const { data = [] } = useSurveys();
  const { data: completed = [], mutate } = useSWR<number[]>(
    "surveys/completed/" + ticket,
    (k: string) => api<number[]>(k),
  );
  return (
    <>
      {data
        .filter((s) => s.active)
        .map((s) =>
          completed.includes(s.id) ? (
            <small key={s.id}>پاسخ شما به «{s.title}» ثبت شد.</small>
          ) : (
            <details key={s.id}>
              <summary>
                {phone ? "ثبت تلفنی · " : ""}
                {s.title}
              </summary>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  run(async () => {
                    await api("surveys/" + s.id, {
                      ticket,
                      source: phone ? "phone" : "portal",
                      answers: s.questions.map((q, i) => {
                        const a = d.getAll(String(i));
                        return !a.length || a[0] === ""
                          ? null
                          : q.type === "multi"
                            ? a
                            : ["rating", "nps"].includes(q.type)
                              ? Number(a[0])
                              : a[0];
                      }),
                    });
                    await mutate();
                  });
                }}
              >
                <Inputs questions={s.questions} />
                <button className="primary">ثبت پاسخ‌ها</button>
              </form>
            </details>
          ),
        )}
    </>
  );
}
