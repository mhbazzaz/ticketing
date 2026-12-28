import crypto from "node:crypto";
import { test, expect, Page } from "@playwright/test";
async function login(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button", { name: "ورود", exact: true }).click();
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
  await page.getByRole("button", { name: "صف ارسال" }).click();
  await expect(page.getByText("صد ارسال اخیر")).toBeVisible();
  await page.getByRole("button", { name: "گزارش‌ها" }).click();
  await page.locator("[name=group]").selectOption("channel");
  await page.getByText("اجرا", { exact: true }).click();
  await expect(page.locator("table")).toContainText("پرتال");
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
  await expect(page.locator(".thread h2")).toHaveText("تاریخچه گفتگو");
  const rows = page.locator(".messages article");
  await expect(rows).toHaveCount(50);
  await page.getByText("پیام‌های قدیمی‌تر").click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("آغاز گفتگو");
  await page.getByText("آخرین پیام‌ها").click();
  await expect(rows.last()).toContainText("پیام شماره 50");
});
