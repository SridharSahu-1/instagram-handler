import Link from "next/link";
import { logout } from "@/lib/auth/actions";
export function Shell({
  children,
  active = "overview",
}: {
  children: React.ReactNode;
  active?: string;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">◉</span>
          <span>
            Instagram<span className="brand-sub">HANDLER / STUDIO</span>
          </span>
        </Link>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {[
            ["/", "Overview", "overview"],
            ["/ideas", "Ideas & research", "ideas"],
            ["/drafts", "Draft studio", "drafts"],
            ["/calendar", "Publishing calendar", "calendar"],
            ["/analytics", "Audience & outcomes", "analytics"],
            ["/operations", "Operations & recovery", "operations"],
            ["/settings", "Setup & connections", "settings"],
          ].map(([href, label, id]) => (
            <Link
              key={id}
              href={href}
              className={active === id ? "nav-link active" : "nav-link"}
            >
              {label}
              <span>↗</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="owner-badge">
            <span className="avatar">S</span>
            <div>
              Owner workspace<small>One account. Your direction.</small>
            </div>
          </div>
          <form action={logout}>
            <button className="text-button">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <span>YOUR CREATIVE WORKSPACE</span>
          <span className="status-pill">Independent studio</span>
        </header>
        {children}
      </main>
    </div>
  );
}
