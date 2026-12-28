import { Confirm } from "./modal";
import { useState } from "react";
import useSWR from "swr";
import { api, Run, fa, values } from "./common";
type Question = { label: string; type: string; options?: string[] };
type Survey = {
  id: number;
  title: string;
  questions: Question[];
  active: boolean;
};
function useSurveys() {
  return useSWR<Survey[]>("surveys", (k: string) => api<Survey[]>(k));
}
function Results({ id }: { id: number }) {
  const { data = [] } = useSWR<
    { ticket: number; answers: (string | number)[] }[]
  >("surveys/" + id, (k: string) =>
    api<{ ticket: number; answers: (string | number)[] }[]>(k),
  );
  return (
    <>
      {data.length ? (
        data.map((a) => (
          <p key={a.ticket}>
            تیکت {fa(a.ticket)} · {a.answers.join(" / ")}
          </p>
        ))
      ) : (
        <small>هنوز پاسخی ثبت نشده است</small>
      )}
    </>
  );
}
export function Surveys({ run }: { run: Run }) {
  const { data = [], mutate } = useSurveys();
  const [types, set] = useState(["rating"]);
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
              questions: types.map((type, i) => ({
                type,
                label: d["q" + i],
                options: d["o" + i]?.split("،").map((x) => x.trim()),
              })),
            });
            form.reset();
            set(["rating"]);
            await mutate();
          });
        }}
      >
        <label>
          عنوان نظرسنجی
          <input required minLength={2} name="title" />
        </label>
        {types.map((type, i) => (
          <div className="stack question" key={i}>
            <div className="row">
              <label>
                پرسش {fa(i + 1)}
                <input required minLength={2} name={"q" + i} />
              </label>
              <label>
                نوع پاسخ
                <select
                  value={type}
                  onChange={(e) =>
                    set(types.map((v, j) => (j === i ? e.target.value : v)))
                  }
                >
                  <option value="rating">امتیاز ۱ تا ۵</option>
                  <option value="choice">چندگزینه‌ای</option>
                  <option value="text">متن آزاد</option>
                </select>
              </label>
            </div>
            {type === "choice" && (
              <label>
                گزینه‌ها را با «،» جدا کنید
                <input name={"o" + i} required placeholder="بله، خیر" />
              </label>
            )}
          </div>
        ))}
        <div className="row">
          <button
            type="button"
            disabled={types.length >= 20}
            onClick={() => set([...types, "text"])}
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
          <button className="primary">انتشار</button>
        </div>
      </form>
      {data.map((s) => (
        <details key={s.id}>
          <summary>
            {s.title} · {s.active ? "فعال" : "پایان‌یافته"}
          </summary>
          <p>{s.questions.map((q) => q.label).join(" / ")}</p>
          <Results id={s.id} />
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
export function Feedback({ ticket, run }: { ticket: number; run: Run }) {
  const { data = [] } = useSurveys();
  const { data: completed = [], mutate } = useSWR<number[]>(
    "surveys/completed/" + ticket,
    (k: string) => api<number[]>(k),
  );
  return (
    <>
      {data.map((s) =>
        completed.includes(s.id) ? (
          <small key={s.id}>پاسخ شما به «{s.title}» ثبت شد.</small>
        ) : (
          <details key={s.id}>
            <summary>{s.title}</summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const d = values(e.currentTarget);
                run(async () => {
                  await api("surveys/" + s.id, {
                    ticket,
                    answers: s.questions.map((q, i) =>
                      q.type === "rating" ? Number(d[i]) : d[i],
                    ),
                  });
                  await mutate();
                });
              }}
            >
              {s.questions.map((q, i) => (
                <label key={i}>
                  {q.label}
                  {q.type === "text" ? (
                    <textarea name={String(i)} required maxLength={1000} />
                  ) : (
                    <select name={String(i)} required>
                      <option value="">انتخاب پاسخ</option>
                      {(q.options || ["1", "2", "3", "4", "5"]).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  )}
                </label>
              ))}
              <button className="primary">ثبت پاسخ‌ها</button>
            </form>
          </details>
        ),
      )}
    </>
  );
}
