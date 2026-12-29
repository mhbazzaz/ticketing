import { useState } from "react";
import useSWR from "swr";
import type {
  SavedView,
  ViewLibrary,
  IntakeField,
  User,
} from "@desk/contracts";
import { api, channels, Options, Run, values } from "./common";
import { Modal, Confirm } from "./modal";
import { JalaliDate } from "./jalali-date";

export const columns = {
  customer: "مشتری",
  priority: "اولویت",
  status: "وضعیت",
  time: "زمان",
  number: "شماره",
};
export type FilterSet = Record<string, string>;
export function Views({
  me,
  people,
  categories,
  run,
  apply,
  current,
  showColumns,
}: {
  me: User;
  people: User[];
  categories: string[];
  run: Run;
  apply: (v: FilterSet, c: string[]) => void;
  current: FilterSet;
  showColumns: string[];
}) {
  const { data, mutate } = useSWR<ViewLibrary>("views", api);
  const { data: fields = [] } = useSWR<IntakeField[]>("fields", api);
  const [open, set] = useState(false);
  const [edit, change] = useState<SavedView>();
  function useView(v: SavedView) {
    apply(
      Object.fromEntries(
        Object.entries(v.filters).map(([k, x]) => [k, String(x)]),
      ),
      v.columns,
    );
    set(false);
  }
  const defaults = edit?.filters ?? current;
  const list = (
    name: string,
    label: string,
    rows: { id: number; name: string }[],
  ) => (
    <label>
      {label}
      <select name={name} defaultValue={defaults[name] ?? ""}>
        <option value="">همه</option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </label>
  );
  const select = (name: string, label: string, items: FilterSet) => (
    <label>
      {label}
      <select name={name} defaultValue={defaults[name] ?? ""}>
        <option value="">همه</option>
        <Options map={items} />
      </select>
    </label>
  );
  if (!data) return null;
  return (
    <>
      <button
        type="button"
        className="advanced"
        onClick={() => {
          change(undefined);
          set(true);
        }}
      >
        نمای پیشرفته
      </button>
      {open && (
        <Modal title="نماها و فیلترهای پیشرفته" close={() => set(false)}>
          <form
            className="modal-form"
            key={edit?.id ?? 0}
            onSubmit={(e) => {
              e.preventDefault();
              const el = e.currentTarget,
                d = values(el);
              const { name, share, pinned, column, ...rest } = d;
              const filter = Object.fromEntries(
                Object.entries({ ...defaults, ...rest })
                  .filter(([k, v]) => v !== "" && k !== "cursor")
                  .map(([k, v]) => [k, String(v)]),
              );
              const cols = new FormData(el).getAll("column").map(String);
              if (name.trim())
                run(async () => {
                  await api("views", {
                    name,
                    team: Number(share) || null,
                    pinned: !!pinned,
                    filters: filter,
                    columns: cols,
                    id: edit?.id,
                  });
                  await mutate();
                  apply(filter, cols);
                  set(false);
                });
              else {
                apply(filter, cols);
                set(false);
              }
            }}
          >
            <div className="modal-body stack">
              {data.views.map((v) => (
                <div key={v.id} className="row">
                  <button type="button" onClick={() => useView(v)}>
                    {v.name}
                  </button>
                  {me.id === v.owner && (
                    <>
                      <button type="button" onClick={() => change(v)}>
                        ویرایش
                      </button>
                      <Confirm
                        title="حذف نما"
                        description={v.name}
                        action="حذف"
                        onConfirm={() =>
                          run(async () => {
                            await api("views/" + v.id, undefined, "DELETE");
                            await mutate();
                            change(undefined);
                          })
                        }
                      />
                    </>
                  )}
                </div>
              ))}
              <div className="field-grid">
                {select(
                  "category",
                  "خدمت",
                  Object.fromEntries(categories.map((c) => [c, c])),
                )}
                {select("channel", "کانال", {
                  ...channels,
                  sms: "پیامک",
                  whatsapp: "واتس‌اپ",
                })}
                {list("agent", "کارشناس", people)}
                {list("company", "شرکت", data.companies)}
                {list("team", "تیم", data.teams)}
                {select("approval", "تأیید", {
                  none: "بدون تأیید",
                  approved: "تأیید شده",
                  rejected: "رد شده",
                  pending: "در انتظار",
                })}
                {select("sla", "مهلت", {
                  soon: "کمتر از یک ساعت",
                  ok: "بیش از یک ساعت",
                  overdue: "معوق",
                })}
                {select("attachment", "دارای پیوست", { yes: "بله" })}
                {select("unassigned", "بدون مسئول", { yes: "بله" })}
                {select("waiting", "منتظر مشتری", { yes: "بله" })}
                {list("field", "فیلد", fields)}
                <label>
                  مقدار فیلد
                  <input name="value" defaultValue={defaults.value ?? ""} />
                </label>
              </div>
              {Object.entries({
                created: "ثبت",
                updated: "تغییر",
                resolved: "حل",
              }).map(([k, v]) => (
                <div className="row" key={k}>
                  {["From", "To"].map((suffix, i) => (
                    <label key={suffix}>
                      {v} {i ? "تا" : "از"}
                      <JalaliDate
                        name={k + suffix}
                        label={v + (i ? " تا" : " از")}
                        defaultValue={String(defaults[k + suffix] ?? "")}
                      />
                    </label>
                  ))}
                </div>
              ))}
              <label>
                ترتیب تغییرات
                <select name="sort" defaultValue={defaults.sort ?? "recent"}>
                  <option value="recent">جدیدترین</option>
                  <option value="oldest">قدیمی‌ترین</option>
                </select>
              </label>
              <div className="tag-list">
                {Object.entries(columns).map(([k, v]) => (
                  <label key={k} className="check">
                    <input
                      type="checkbox"
                      name="column"
                      value={k}
                      defaultChecked={(edit?.columns ?? showColumns).includes(
                        k,
                      )}
                    />
                    {v}
                  </label>
                ))}
              </div>
              <div className="row">
                <label>
                  نام برای ذخیره نما
                  <input name="name" minLength={2} defaultValue={edit?.name} />
                </label>
                <label>
                  اشتراک با
                  <select name="share" defaultValue={edit?.team ?? ""}>
                    <option value="">خصوصی</option>
                    {data.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  name="pinned"
                  defaultChecked={edit?.pinned}
                />
                سنجاق به صندوق
              </label>
            </div>
            <footer>
              <button
                type="button"
                onClick={() => {
                  apply({}, Object.keys(columns));
                  set(false);
                }}
              >
                پاک کردن
              </button>
              <button className="primary">اعمال نما</button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Pinned({
  apply,
}: {
  apply: (f: FilterSet, c: string[]) => void;
}) {
  const { data } = useSWR<ViewLibrary>("views", api);
  const pinned = data?.views.filter((v) => v.pinned);
  if (!pinned?.length) return null;
  return (
    <div className="pinned">
      {pinned.map((v) => (
        <button
          key={v.id}
          onClick={() =>
            apply(
              Object.fromEntries(
                Object.entries(v.filters).map(([k, x]) => [k, String(x)]),
              ),
              v.columns,
            )
          }
        >
          {v.name}
        </button>
      ))}
    </div>
  );
}
