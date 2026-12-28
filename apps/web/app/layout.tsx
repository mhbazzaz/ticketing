import "@fontsource/vazirmatn/400.css";
import localFont from "next/font/local";
import "./style.css";
import "./modal.css";

const estedad = localFont({
  src: "./fonts/Estedad.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--estedad",
});
export const metadata = { title: "رسا | میز پشتیبانی" };
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html className={estedad.variable} lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
