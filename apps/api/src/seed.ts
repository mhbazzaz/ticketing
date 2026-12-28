import { hash } from "bcryptjs";
import { Database } from "./core";
import { Tickets } from "./tickets/tickets.service";
export async function seed(db: Database, tickets: Tickets) {
  const password = process.env.ADMIN_PASSWORD;
  if (password) {
    if (password.length < 10 || Buffer.byteLength(password) > 72)
      throw Error("Invalid ADMIN_PASSWORD");
    if (
      !(
        await db.query("select id from users where email=$1", [
          (process.env.ADMIN_EMAIL || "admin@desk.test").toLowerCase(),
        ])
      ).rowCount
    )
      await db.query(
        "insert into users(name,email,password,role) values('سارا کریمی',$1,$2,'admin') on conflict do nothing",
        [
          (process.env.ADMIN_EMAIL || "admin@desk.test").toLowerCase(),
          await hash(password, 12),
        ],
      );
  }
  if (
    process.env.DEMO_PASSWORD &&
    process.env.NODE_ENV !== "production" &&
    !(await db.query("select id from tickets limit 1")).rowCount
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
      const user = (
        await db.query(
          "insert into users(name,email,password,role) values($1,$2,$3,'customer') on conflict(email) do nothing returning id,name,email,role",
          [names[i], "demo" + i + "@desk.test", demo],
        )
      ).rows[0];
      if (!user) continue;
      const { id } = await tickets.open(user, {
        subject: topics[i],
        body: bodies[i],
        category: ["مالی", "حساب کاربری", "فنی", "سفارش"][i % 4],
        priority: ["urgent", "normal", "high", "low"][i % 4],
      });
      await db.query(
        "update tickets set updated=now()-make_interval(mins=>$2),status=$3 where id=$1",
        [
          id,
          i * 13 + 2,
          [
            "open",
            "working",
            "open",
            "open",
            "working",
            "open",
            "open",
            "open",
          ][i],
        ],
      );
    }
    await db.query(
      "insert into articles(title,category,body) values('دریافت نسخه چاپی فاکتور','مالی','در بخش مالی، فاکتور موردنظر را باز کنید و گزینه چاپ را بزنید.') on conflict do nothing",
    );
  }
}
