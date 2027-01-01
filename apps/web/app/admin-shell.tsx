"use client";
import type { ReactNode } from "react";

export type AdminSection = { id: string; label: string; count?: string };

export function AdminShell({
  lead,
  sections,
  current,
  onChange,
  children,
}: {
  lead: string;
  sections: AdminSection[];
  current: string;
  onChange: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <section className="workspace admin-page">
      <p className="admin-lead">{lead}</p>
      <div className="admin-layout">
        <nav className="admin-nav" aria-label="بخش‌های این صفحه">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              aria-current={current === section.id ? "page" : undefined}
              className={current === section.id ? "current" : ""}
              onClick={() => onChange(section.id)}
            >
              <span>{section.label}</span>
              {section.count ? <small>{section.count}</small> : null}
            </button>
          ))}
        </nav>
        <div className="admin-stage">{children}</div>
      </div>
    </section>
  );
}

export function AdminPanel({
  id,
  current,
  title,
  lead,
  children,
}: {
  id: string;
  current: string;
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <div className="admin-panel" hidden={current !== id}>
      <header className="admin-panel-head">
        <h2>{title}</h2>
        {lead ? <p className="section-lead">{lead}</p> : null}
      </header>
      {children}
    </div>
  );
}
