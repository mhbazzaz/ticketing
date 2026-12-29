import { eq } from "drizzle-orm";
import { users, tickets as ticketTable, articles } from "./database/schema";
import { sql } from "drizzle-orm";
import { hash } from "bcryptjs";
import { Database } from "./core";
import { Tickets } from "./tickets/tickets.service";
export async function seed(database: Database, tickets: Tickets) {
  const db = database.orm;
  const password = process.env.ADMIN_PASSWORD;
  if (password) {
    if (password.length < 10 || Buffer.byteLength(password) > 72)
      throw Error("Invalid ADMIN_PASSWORD");

    const email = (process.env.ADMIN_EMAIL || "admin@desk.test").toLowerCase();
    const [admin] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));
    if (!admin)
      await db
        .insert(users)
        .values({
          name: "سارا کریمی",
          email,
          password: await hash(password, 12),
          role: "admin",
        })
        .onConflictDoNothing();
  }
  if (
    process.env.DEMO_PASSWORD &&
    process.env.NODE_ENV !== "production" &&
    !(await db.select({ id: ticketTable.id }).from(ticketTable).limit(1)).length
  ) {
    const demo = await hash(process.env.DEMO_PASSWORD, 12);
    const names = [
      "آرمان رضایی",
      "نگار احمدی",
      "علی کاوه",
      "پریسا مرادی",
      "مانی بهرامی",
      "هستی راد",
      "کیان نوری",
      "لیلا افشار",
    ];
    const topics = [
      "مغایرت مبلغ فاکتور آذرماه",
      "فعال‌سازی حساب کاربری",
      "خطای دریافت گزارش فروش",
      "تغییر نشانی ارسال سفارش",
      "تمدید اشتراک سالانه",
      "بازیابی رمز عبور",
      "افزودن همکار جدید",
      "پیگیری بازگشت وجه",
    ];
    const bodies = [
      "سلام، مبلغ فاکتور آذر با مبلغی که از حساب ما کسر شده تفاوت دارد. لطفاً بررسی کنید.",
      "لینک فعال‌سازی برای من ارسال نشده است.",
      "خروجی اکسل گزارش فروش خالی است.",
      "آیا امکان تغییر آدرس پیش از ارسال وجود دارد؟",
      "برای پرداخت سالانه به پیش‌فاکتور نیاز دارم.",
      "پیامک بازیابی را دریافت نکردم.",
      "چطور یک کارشناس جدید تعریف کنم؟",
      "مبلغ سفارش لغوشده چه زمانی واریز می‌شود؟",
    ];
    for (let i = 7; i >= 0; i--) {
      const [user] = await db
        .insert(users)
        .values({
          name: names[i],
          email: "demo" + i + "@desk.test",
          password: demo,
          role: "customer",
        })
        .onConflictDoNothing({ target: users.email })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
        });
      if (!user) continue;
      const { id } = await tickets.open(user, {
        subject: topics[i],
        body: bodies[i],
        category: ["مالی", "حساب کاربری", "فنی", "سفارش"][i % 4],
        priority: ["urgent", "normal", "high", "low"][i % 4],
      });

      await db
        .update(ticketTable)
        .set({
          updated: sql`now()-make_interval(mins=>${i * 13 + 2})`,
          status: i === 1 || i === 4 ? "working" : "open",
        })
        .where(eq(ticketTable.id, id));
    }
    await db
      .insert(articles)
      .values({
        title: "دریافت نسخه چاپی فاکتور",
        category: "مالی",
        body: "در بخش مالی، فاکتور موردنظر را باز کنید و گزینه چاپ را بزنید.",
      })
      .onConflictDoNothing();
  }
}
