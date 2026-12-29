(async () => {
  const host = new URL(document.currentScript.src).origin;
  const request = async (action, data = {}) => {
    const r = await fetch(host + "/api/widget/" + action, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!r.ok) throw Error();
    return r.json();
  };
  const { widget: w, services, name } = await request("config");
  const el = document.createElement("aside");
  document.body.append(el);
  const root = el.attachShadow({ mode: "open" });
  root.innerHTML = `<style>:host{all:initial;position:fixed;z-index:2147483600;bottom:16px;${w.side}:16px;direction:rtl;color:#253849;font:15px/1.7 Vazirmatn,Tahoma,sans-serif}
*{box-sizing:border-box;font:inherit}section{width:min(350px,90vw);border:1px solid #ccd7e1;border-radius:20px;box-shadow:0 12px 40px #17314c29;background:white;padding:18px;margin-bottom:8px;max-height:75dvh;overflow:auto}button{background:${w.color};color:white;padding:9px 16px;border:0;border-radius:14px;cursor:pointer}form{display:grid;gap:10px}input,select,textarea{width:100%;padding:8px;border:1px solid #ccd7e1;border-radius:10px;color:#162739;background:white}p{white-space:pre-wrap;overflow-wrap:anywhere;padding:9px;background:#f1f5f8;border-radius:10px}div{max-height:28dvh;overflow:auto}[hidden]{display:none}</style>
<section hidden lang="fa"><strong></strong><p></p><div role="log"></div>
<form><fieldset style="border:none;padding:0;margin:0"><label>نام<input minlength="2" maxlength="180" name="name"></label><label>ایمیل<input type="email" name="email"></label><label>خدمت<select name="category"></select></label></fieldset>
<label>پیام<textarea required maxlength="12000" name="body"></textarea></label><input type="file" aria-label="پیوست" name="file">
<button>ارسال پیام</button></form><label hidden>امتیاز گفتگو<select aria-label="امتیاز گفتگو"><option value="">انتخاب</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label><small role="status"></small></section><button aria-expanded="false"></button>`;
  const find = (s) => root.querySelector(s),
    panel = find("section"),
    toggle = find("section+button"),
    form = find("form"),
    fields = find("fieldset"),
    log = find("div"),
    status = find("small"),
    rating = find("form+label"),
    key = "rasa:" + host;
  let token = sessionStorage.getItem(key),
    pending = false;
  find("strong").textContent = name;
  find("p").textContent = w.greeting;
  toggle.textContent = w.label;
  for (const input of fields.querySelectorAll("input"))
    input.required = w.identified;
  const select = find("select");
  select.parentElement.hidden = !services.length;
  services.forEach((s) => select.add(new Option(s, s)));
  async function update() {
    if (!token || panel.hidden || pending) return;
    pending = true;
    try {
      const r = await request("read", { token });
      fields.hidden = fields.disabled = true;
      rating.hidden = false;
      form.hidden = r.archived;
      if (log.dataset.last !== String(r.messages.at(-1)?.id)) {
        log.replaceChildren(
          ...r.messages.map((m) => {
            const p = document.createElement("p");
            p.textContent =
              (m.mine ? "شما" : w.agent) +
              " · " +
              m.body +
              (m.filename ? " · " + m.filename : "");
if(m.filename){const link=document.createElement("button");link.textContent="دریافت پیوست";link.onclick=async()=>{try{const file=await request("file",{token,mid:m.id});const bytes=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0)),a=document.createElement("a");a.href=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));a.download=file.filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch{status.textContent="دریافت پیوست ممکن نیست"}};p.append(link)}
            return p;
          }),
        );
        log.dataset.last = r.messages.at(-1)?.id;
        log.scrollTop = log.scrollHeight;
      }
      status.textContent = r.archived ? "گفتگو پایان یافت" : "";
    } catch {
      status.textContent = "گفتگو در دسترس نیست";
    } finally {
      pending = false;
    }
  }
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) {
      fields.disabled = fields.hidden = !!token;
      update();
      find("textarea").focus();
    }
  };
  rating.onchange = async (e) => {
    if (e.target.value)
      try {
        await request("rate", { token, score: +e.target.value });
        rating.textContent = "سپاس از بازخورد شما";
      } catch {
        status.textContent = "امتیاز ثبت نشد";
      }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = find("form button");
    if (b.disabled) return;
    b.disabled = true;
    try {
      const { file, ...data } = Object.fromEntries(new FormData(form));
      for (const k in data) if (!data[k]) delete data[k];
      if (file.size > 2097152) {
        status.textContent = "حداکثر حجم دو مگابایت";
        return;
      }
      if (file.size)
        data.file = {
          name: file.name,
          data: await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          }),
        };
      if (token) await request("send", { ...data, token });
      else {
        const r = await request("start", data);
        token = r.token;
        sessionStorage.setItem(key, token);
        fields.hidden = fields.disabled = true;
      }
      form.reset();
      await update();
    } catch {
      status.textContent = "ارسال ممکن نیست. اطلاعات را بررسی کنید.";
    } finally {
      b.disabled = false;
    }
  };
  setInterval(() => {
    if (!document.hidden) update();
  }, 6000);
})().catch(() => {});
