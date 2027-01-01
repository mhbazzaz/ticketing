"use client";
import { Logo } from "./common";
import { ThemeToggle } from "./theme";

export function HelpChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="help-shell">
      <header className="help-bar">
        <a href="/" className="help-brand" aria-label="ورود به میز پشتیبانی">
          <Logo />
        </a>
        <div className="line">
          <a href="/">ورود به میز پشتیبانی</a>
          <ThemeToggle />
        </div>
      </header>
      {children}
    </div>
  );
}
