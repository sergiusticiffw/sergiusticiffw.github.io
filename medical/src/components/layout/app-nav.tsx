"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useAdd } from "@/components/layout/add-provider";

const links = [
  {
    href: "/",
    label: "Acasă",
    match: (path: string) =>
      path === "/" || path === "/profiles" || path.startsWith("/profiles/"),
  },
  {
    href: "/records",
    label: "Dosar",
    match: (path: string) => path.startsWith("/records"),
  },
  {
    href: "/assistant",
    label: "Asistent",
    match: (path: string) => path.startsWith("/assistant"),
  },
  {
    href: "/profile",
    label: "Cont",
    match: (path: string) =>
      path === "/profile" || path.startsWith("/profile/") || path.startsWith("/family"),
  },
] as const;

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M10 21v-6h4v6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
      <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 19c1.2-3 3.7-5 7-5s5.8 2 7 5" />
    </svg>
  );
}

const icons = {
  "/": HomeIcon,
  "/records": ListIcon,
  "/assistant": ChatIcon,
  "/profile": UserIcon,
} as const;

export function AppNav() {
  const pathname = usePathname();
  const add = useAdd();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur"
      aria-label="Pagini"
    >
        <ul className={`mx-auto grid max-w-3xl ${add ? "grid-cols-5" : "grid-cols-4"}`}>
        {links.map((link) => {
          const active = link.match(pathname);
          const Icon = icons[link.href];
          return [
            <li key={link.href}>
              <Link
                href={link.href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[0.8125rem] font-semibold text-primary before:absolute before:inset-x-5 before:top-0 before:h-0.5 before:rounded-full before:bg-primary focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none"
                    : "relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[0.8125rem] text-muted-foreground focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none"
                }
              >
                <Icon />
                {link.label}
              </Link>
            </li>,
            add && link.href === "/records" ? (
              <li key="add">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-[0.8125rem] font-medium text-primary focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={() => add()}
                >
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                    <Plus className="size-5" aria-hidden />
                  </span>
                  Adaugă
                </button>
              </li>
            ) : null,
          ];
        })}
      </ul>
    </nav>
  );
}
