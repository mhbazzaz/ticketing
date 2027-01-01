import crypto from "node:crypto";
import { test, expect, Page } from "@playwright/test";
async function login(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  if (email.startsWith("demo")) {
    await expect(page.locator("h1")).toHaveText("خانه پشتیبانی");
    await page.getByText("مشاهده صندوق", { exact: true }).click();
  }
  await expect(page.locator("h1")).toHaveText("صندوق تیکت‌ها");
  await page.evaluate(() => document.fonts.ready);
}
test("desktop assignment, notes and search", async ({ page }, info) => {
  await login(
    page,
    process.env.ADMIN_EMAIL || "admin@desk.test",
    process.env.ADMIN_PASSWORD!,
  );
  await expect(page.locator(".messages article").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("desktop.png") });
  await page.getByLabel("جستجو").fill("مغایرت");
  await expect(page.locator(".item")).toHaveCount(1);
  await page.getByLabel("کارشناس").selectOption({ label: "سارا کریمی" });
  await expect(page.locator(".messages")).toContainText("تغییر مشخصات");
  await page.getByText("یادداشت داخلی", { exact: true }).click();
  await page.locator("textarea").fill("نیاز به بررسی واحد مالی");
  await page.getByText("ثبت یادداشت").click();
  await expect(page.locator(".messages")).toContainText("نیاز به بررسی");
  await page.getByText("گزارش‌ها").click();
  await expect(page.locator(".metrics")).toBeVisible();
});
test("mobile customer creates and follows a ticket", async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, "demo0@desk.test", process.env.DEMO_PASSWORD!);
  await page.getByLabel("منو").click();
  await page.getByText("تیکت جدید").click();
  await page.locator("[name=subject]").fill("سؤال درباره پرداخت");
  await page.locator("[name=body]").fill("آیا پرداخت ثبت شد؟");
  await page.getByText("ثبت تیکت").click();
  await expect(page.locator(".messages")).toContainText("آیا پرداخت ثبت شد؟");
  await expect(page.getByText("یادداشت داخلی")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("mobile.png") });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(375);
  await page.getByLabel("بازگشت").click();
  await expect(page.locator(".item").first()).toContainText(
    "سؤال درباره پرداخت",
  );
});
test("two accounts exchange replies, private notes and feedback", async ({
  browser,
}) => {
  const client = await browser.newPage(),
    agent = await browser.newPage();
  await Promise.all([
    login(client, "demo1@desk.test", process.env.DEMO_PASSWORD!),
    login(
      agent,
      process.env.ADMIN_EMAIL || "admin@desk.test",
      process.env.ADMIN_PASSWORD!,
    ),
  ]);
  const subject = "بررسی اشتراک " + Date.now();
  await client.getByText("تیکت جدید").click();
  await client.locator("[name=subject]").fill(subject);
  await client.locator("[name=channel]").selectOption("chat");
  await client.locator("[name=body]").fill("صورتحساب جدید");
  await client.getByText("ثبت تیکت").click();
  await expect(client.locator(".thread h2")).toHaveText(subject);
  await agent.locator(".item").filter({ hasText: subject }).click();
  await agent.getByText("یادداشت داخلی", { exact: true }).click();
  await agent.locator("textarea").fill("محرمانه");
  await agent.getByText("ثبت یادداشت").click();
  await expect(agent.locator(".messages")).toContainText("محرمانه");
  await agent.getByText("پاسخ", { exact: true }).click();
  await agent.locator("textarea").fill("صورتحساب صادر شد");
  await agent.getByText("ارسال پاسخ").click();
  await expect(agent.locator(".messages")).toContainText("صورتحساب صادر شد");
  await agent.getByLabel("وضعیت", { exact: true }).selectOption("resolved");
  await expect(agent.locator(".thread .badge")).toHaveText("حل‌شده");
  await expect(client.locator(".messages")).toContainText("صورتحساب صادر شد");
  await expect(client.locator(".messages")).not.toContainText("محرمانه");
  await client.getByLabel("5", { exact: true }).click();
  await expect(client.locator('.messages svg[fill="#ffc247"]')).toHaveCount(5);
  await Promise.all([client.close(), agent.close()]);
});
test("registration and tablet layout", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("/");
  await page.getByText("ساخت حساب مشتری").click();
  await page.locator("[name=name]").fill("مشتری جدید");
  await page
    .locator("[name=email]")
    .fill("visitor" + Date.now() + "@desk.test");
  await page.locator("[name=password]").fill(crypto.randomUUID());
  await page.getByText("ثبت‌نام و ورود").click();
  await expect(page.getByText("تیکتی پیدا نشد")).toBeVisible();
  await expect(page.getByText("مخاطبان")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(900);
});
test("manager builds a survey, checks delivery queue and exports reports", async ({
  page,
}) => {
  await login(
    page,
    process.env.ADMIN_EMAIL || "admin@desk.test",
    process.env.ADMIN_PASSWORD!,
  );
  await page.getByRole("button", { name: "نظرسنجی‌ها" }).click();
  await page.locator("[name=title]").fill("کیفیت پاسخ");
  await page.locator("[name=q0]").fill("چقدر راضی بودید؟");
  await page.getByText("افزودن پرسش").click();
  await page.locator("[name=q1]").fill("چه چیزی بهتر شود؟");
  await page.getByText("انتشار", { exact: true }).click();
  await expect(page.locator("summary")).toContainText("کیفیت پاسخ");
  await page.getByRole("button", { name: "گردش کار" }).click();
  await page.locator("[name=approval]").check();
  await page.getByText("افزودن قانون").click();
  await expect(page.getByText(/نیازمند تأیید/)).toBeVisible();
  await page.locator("summary").filter({ hasText: "قوانین پیشرفته" }).click();
  const rule = page.locator("details").filter({ hasText: "ثبت قانون پیشرفته" });
  await rule.locator("[name=name]").fill("تغییر اولویت");
  await rule.locator("[name=do_priority]").selectOption("high");
  await rule.locator("[name=enabled]").uncheck();
  await rule.getByText("ثبت قانون پیشرفته", { exact: true }).click();
  await expect(rule.getByText(/تغییر اولویت/)).toBeVisible();
  await page.getByRole("button", { name: "صف ارسال" }).click();
  await expect(page.getByText("صد ارسال اخیر")).toBeVisible();
  await page.getByRole("button", { name: "گزارش‌ها" }).click();
  await page.locator("[name=group]").selectOption("channel");
  await page.getByText("اجرا", { exact: true }).click();
  await expect(
    page.getByRole("table", { name: "گزارش تیکت‌ها" }),
  ).toContainText("پرتال");
  const download = page.waitForEvent("download");
  await page.locator('a[download],a[href*="reports/csv"]').first().click();
  expect((await download).suggestedFilename()).toBe("report.csv");
});

test("customer browses older messages and returns to the latest page", async ({
  page,
}) => {
  await login(page, "demo0@desk.test", process.env.DEMO_PASSWORD!);
  const headers = { "x-desk": "1" };
  const created = await page.request.post("/api/tickets", {
    headers,
    data: {
      subject: "تاریخچه گفتگو",
      category: "سایر",
      priority: "normal",
      body: "آغاز گفتگو",
    },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  for (let i = 1; i <= 50; i++) {
    const reply = await page.request.post(`/api/tickets/${id}/messages`, {
      headers,
      data: { body: "پیام شماره " + i },
    });
    expect(reply.ok()).toBeTruthy();
  }
  await page.reload();
  await page.getByText("مشاهده صندوق", { exact: true }).click();
  await expect(page.locator(".thread h2")).toHaveText("تاریخچه گفتگو");
  const rows = page.locator(".messages article");
  await expect(rows).toHaveCount(50);
  await page.getByText("پیام‌های قدیمی‌تر").click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("آغاز گفتگو");
  await page.getByText("آخرین پیام‌ها").click();
  await expect(rows.last()).toContainText("پیام شماره 50");
});
test("reply and note drafts survive switching tickets and a delayed send", async ({
  page,
}) => {
  await login(
    page,
    process.env.ADMIN_EMAIL || "admin@desk.test",
    process.env.ADMIN_PASSWORD!,
  );
  const draft = page.locator(".compose textarea");
  const subject = await page.locator(".thread h2").innerText();
  await draft.fill("پیش‌نویس پاسخ");
  await page.getByText("یادداشت داخلی", { exact: true }).click();
  await expect(draft).toHaveValue("");
  await draft.fill("برای همکاران");
  await page.locator(".item").nth(1).click();
  await expect(draft).toHaveValue("");
  await page.locator(".item").filter({ hasText: subject }).first().click();
  await expect(draft).toHaveValue("پیش‌نویس پاسخ");
  await page.getByText("یادداشت داخلی", { exact: true }).click();
  await expect(draft).toHaveValue("برای همکاران");
  await page.getByText("پاسخ", { exact: true }).click();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/tickets/*/messages", async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByText("ارسال پاسخ", { exact: true }).click();
  await expect(page.getByText("در حال ارسال…", { exact: true })).toBeVisible();
  await draft.fill("پیام بعدی");
  release();
  await expect(page.locator(".messages")).toContainText("پیش‌نویس پاسخ");
  await expect(draft).toHaveValue("پیام بعدی");
});

test("editors and confirmation dialogs keep focus and fit a small screen", async ({
  page,
}) => {
  await login(
    page,
    process.env.ADMIN_EMAIL || "admin@desk.test",
    process.env.ADMIN_PASSWORD!,
  );
  await page.getByRole("button", { name: "دانشنامه", exact: true }).click();
  const publish = page.getByRole("button", {
    name: "انتشار مقاله",
    exact: true,
  });
  await publish.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("انتشار مقاله");
  await expect(dialog.locator("select")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(publish).toBeFocused();
  await publish.click();
  const title = "راهنمای مشتری " + Date.now();
  await dialog.locator("[name=title]").fill(title);
  await dialog
    .locator("textarea")
    .fill("در حساب کاربری، بخش سفارش‌ها را باز کنید.");
  await dialog.getByText("ذخیره", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const guide = page.locator(".guide").filter({ hasText: title });
  await guide.locator("summary").click();
  await guide.getByText("حذف", { exact: true }).click();
  await expect(dialog.getByText("انصراف")).toBeFocused();
  await dialog.getByText("انصراف").click();
  await expect(guide).toBeVisible();
  await guide.getByText("حذف", { exact: true }).click();
  await dialog.getByText("حذف", { exact: true }).click();
  await expect(guide).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 560 });
  await page.locator(".mobile-new").click();
  await expect(dialog.getByText("ثبت تیکت", { exact: true })).toBeInViewport();
  await dialog.locator("textarea").focus();
  await expect(dialog.getByText("ثبت تیکت", { exact: true })).toBeInViewport();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
    0,
  );
  await dialog.getByText("انصراف").click();
  await expect(page.locator(".mobile-new")).toBeFocused();
});
// Keep the administrator signed in across these workflows without relaxing login limits.
test.describe("administrator workflows", () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await login(
      page,
      process.env.ADMIN_EMAIL || "admin@desk.test",
      process.env.ADMIN_PASSWORD!,
    );
  });
  test.beforeEach(async () => {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("صندوق تیکت‌ها");
  });
  test.afterAll(async () => {
    await page?.close();
  });
  test("administrator configures a service field and applies a tag", async () => {
    await page.getByRole("button", { name: "ساختار و فرم‌ها" }).click();
    const field = "مدل دستگاه " + Date.now(),
      tag = "بازبینی " + Date.now();
    const tags = page.locator(".structure details").first();
    await tags.locator("[name=name]").fill(tag);
    await tags.getByText("ذخیره", { exact: true }).click();
    await expect(tags.locator(".tag").filter({ hasText: tag })).toBeVisible();
    const fields = page.locator(".structure details").nth(1);
    await fields.locator("summary").click();
    await fields.locator("[name=category]").selectOption("فنی");
    await fields.locator("[name=name]").fill(field);
    await fields.getByText("ذخیره", { exact: true }).click();
    await expect(fields).toContainText(field);
    await page.getByRole("button", { name: "تیکت جدید", exact: true }).click();
    await page.locator("dialog [name=category]").selectOption("فنی");
    await expect(page.getByRole("dialog").getByLabel(field)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "صندوق تیکت‌ها" }).click();
    await page.getByLabel("افزودن برچسب").selectOption({ label: tag });
    await expect(page.locator(".thread .tag")).toContainText(tag);
    await page.getByLabel("فیلترها").click();
    await page.getByLabel("فیلتر برچسب").selectOption({ label: tag });
    await expect(page.locator(".item")).toHaveCount(1);
  });
  test("agent inserts a macro, mentions a watcher and pins a view", async () => {
    const title = "پیگیری " + Date.now();
    await page
      .getByRole("navigation")
      .getByRole("button", { name: "پاسخ‌های آماده" })
      .click();
    await page
      .getByRole("navigation", { name: "بخش‌های این صفحه" })
      .getByRole("button", { name: "پاسخ جدید" })
      .click();
    await page.locator("[name=title]").fill(title);
    await page.locator("[name=body]").fill("سلام {{customer_name}}");
    await page.getByRole("button", { name: "ذخیره پاسخ" }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "صندوق تیکت‌ها" }).click();
    await page.locator(".compose").getByLabel("پاسخ‌های آماده").click();
    await page.locator(".macro-row").filter({ hasText: title }).click();
    await expect(page.locator(".compose textarea")).toHaveValue(/^سلام /);
    await page.getByText("یادداشت داخلی", { exact: true }).click();
    await page.locator(".compose textarea").fill("پیگیری @سارا");
    await page.locator(".mention-list button").first().click();
    await page.getByText("ثبت یادداشت", { exact: true }).click();
    await expect(page.locator(".messages .note").last()).toContainText(
      "پیگیری",
    );
    await page.getByLabel("فیلترها").click();
    await page.getByText("نمای پیشرفته").click();
    const dialog = page.locator("dialog");
    await dialog.locator("[name=name]").fill(title);
    await dialog.locator("[name=pinned]").check();
    await dialog.getByText("اعمال نما").click();
    await expect(page.locator(".pinned")).toContainText(title);
  });
  test("published knowledge is searchable at intake and on its public page", async ({
    browser,
  }) => {
    const slug = "repair-" + Date.now(),
      title = "راهنمای عیب‌یابی " + Date.now();
    const result = await page.request.post("/api/articles", {
      headers: { "x-desk": "1" },
      data: {
        slug,
        title,
        category: "فنی",
        body: "## روش بررسی\n\n**بررسی دستگاه**",
        visibility: "public",
      },
    });
    expect(result.ok()).toBeTruthy();
    await page.getByRole("button", { name: "تیکت جدید", exact: true }).click();
    await page.locator("dialog [name=category]").selectOption("فنی");
    await page.getByText(title, { exact: false }).first().click();
    await expect(page.locator("dialog .rich-text strong")).toHaveText(
      "بررسی دستگاه",
    );
    await page.getByText("مشکلم حل شد، بستن فرم").click();
    await expect(page.locator("dialog")).toHaveCount(0);
    const guest = await browser.newPage();
    await guest.goto("/help/" + slug);
    await expect(guest.locator("h1")).toHaveText(title);
    await expect(guest.locator(".rich-text strong")).toHaveText("بررسی دستگاه");
    await guest.close();
  });
  test("portal displays news and prevents intake without an active contract", async ({
    browser,
  }) => {
    const headers = { "x-desk": "1" };
    const settings = {
      name: "رسا",
      color: null,
      logo: null,
      icon: null,
      greeting: "ورود به میز پشتیبانی",
      contracts: true,
      complaint: null,
      purchase: null,
      sections: ["knowledge", "tickets", "announcements", "surveys"],
    };
    const title = "اطلاعیه " + Date.now();
    const client = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    try {
      expect(
        (
          await page.request.post("/api/portal/news", {
            headers,
            data: {
              title,
              body: "ساعات پشتیبانی",
              starts: "2020-01-01",
              ends: "2099-12-30",
              company: null,
              portal: null,
            },
          })
        ).ok(),
      ).toBeTruthy();
      expect(
        (
          await page.request.post("/api/portal/settings", {
            headers,
            data: settings,
          })
        ).ok(),
      ).toBeTruthy();
      await client.goto("/");
      await client.locator("[name=email]").fill("demo0@desk.test");
      await client.locator("[name=password]").fill(process.env.DEMO_PASSWORD!);
      await client.getByRole("button", { name: "ورود", exact: true }).click();
      await expect(client.getByLabel("جستجو در راهنماها")).toBeVisible();
      await expect(client.getByText(title)).toBeVisible();
      await expect(client.getByText(/هنوز کمک/)).toBeDisabled();
      await expect(
        client.locator(".portal-home").getByRole("alert"),
      ).toContainText("قرارداد");
      expect(
        await client.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(375);
    } finally {
      await page.request.post("/api/portal/settings", {
        headers,
        data: { ...settings, contracts: false },
      });
      await client.close();
    }
  });
  test("wallboard opens and exits by keyboard", async () => {
    await page.getByRole("button", { name: "گزارش‌ها" }).click();
    await page.getByText("نمایش تمام‌صفحه").click();
    await expect(page.locator("dialog[open]")).toContainText("خروج از نمایش");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  });
  test("embedded widget starts a ticket and displays public replies", async () => {
    const settings = (
      await (await page.request.get("/api/integrations")).json()
    ).settings;
    const headers = { "x-desk": "1" };
    const origin = new URL(page.url()).origin;
    expect(
      (
        await page.request.post("/api/integrations", {
          headers,
          data: { ...settings, origins: [origin] },
        })
      ).ok(),
    ).toBeTruthy();
    await page.addScriptTag({ url: "/rasa.js" });
    await page.getByRole("button", { name: "گفتگو", exact: true }).click();
    const widget = page.locator("aside").filter({ has: page.getByRole("log") });
    await widget.getByLabel("پیام", { exact: true }).fill("درخواست از ابزارک");
    await widget.getByText("ارسال پیام").click();
    await expect(widget.getByRole("log")).toContainText("درخواست از ابزارک");
    await page.getByRole("button", { name: "گفتگو", exact: true }).click();
    await page.getByText("گفتگو و تماس", { exact: true }).click();
    await expect(
      page.locator("summary").filter({ hasText: "مهمان" }).first(),
    ).toBeVisible();
  });
  test("administrator can create and revoke a read key", async () => {
    await page.getByRole("button", { name: "امنیت و دسترسی" }).click();
    await page.getByText("کلیدهای وب‌سرویس و وب‌هوک").click();
    const form = page.locator("form").filter({ hasText: "صدور کلید" });
    await form.locator("[name=name]").fill("Local client");
    await form.locator("[value=tickets]").check();
    await form.getByText("صدور کلید").click();
    await expect(page.getByLabel("فقط یک بار نمایش داده می‌شود")).toHaveValue(
      /^[a-f0-9]{64}$/,
    );
    await page.getByRole("button", { name: "لغو کلید" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "لغو کلید" })
      .click();
    await expect(page.getByText(/لغوشده/)).toBeVisible();
  });
  test("keyboard shortcuts, print preview, calendar and custom object", async () => {
    await page.keyboard.press("Alt+n");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByLabel("پیش‌نمایش چاپ").click();
    await expect(
      page.locator("dialog .printable article").first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "تقویم تیم" }).click();
    await expect(
      page.locator("h2").filter({ hasText: "تقویم تیم" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "سفارشی‌سازی" }).click();
    await page.locator("summary").filter({ hasText: "ساخت ماژول" }).click();
    const form = page.locator("form").filter({ hasText: "ساخت ماژول جدید" });
    await form.locator("[name=name]").fill("تجهیزات");
    await form.locator("textarea").fill("شماره سریال");
    await form.getByText("ساخت ماژول جدید").click();
    await page.getByLabel("شماره سریال").fill("sample-330");
    await page.getByText("ثبت رکورد").click();
    await expect(
      page.locator("summary").filter({ hasText: "sample-330" }),
    ).toBeVisible();
  });
});
