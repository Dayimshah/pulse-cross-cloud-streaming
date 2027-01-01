"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Home"],
  ["/dashboard", "Dashboard"],
  ["/architecture", "Architecture"],
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/" className="nav-brand">
        <span className="nav-logo" aria-hidden="true">P</span>
        <span className="nav-name">Pulse</span>
        <span className="nav-sub">Cross-cloud streaming</span>
      </Link>
      <div className="nav-links">
        {LINKS.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className={`nav-link ${path === href ? "active" : ""}`}
            aria-current={path === href ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
