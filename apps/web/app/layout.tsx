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
    <html
      className={estedad.variable}
      lang="fa"
      dir="rtl"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("desk-theme");var d=t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.style.colorScheme=d?"dark":"light";}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
