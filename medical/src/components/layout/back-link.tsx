"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

const stack: string[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Remembers whether the app itself navigated here during this visit. */
export function NavigationHistory() {
  const pathname = usePathname();
  useEffect(() => {
    if (stack.at(-1) === pathname) return;
    if (stack.at(-2) === pathname) stack.pop();
    else stack.push(pathname);
    for (const listener of listeners) listener();
  }, [pathname]);
  return null;
}

function labelFor(path: string) {
  if (path === "/") return "Acasă";
  if (path === "/records") return "Dosar";
  if (path.startsWith("/profiles/")) return "Persoană";
  if (path.startsWith("/assistant")) return "Asistent";
  return "Înapoi";
}

export function BackLink({
  href,
  label,
  contextual = false,
}: {
  href: string;
  label: string;
  contextual?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const from = useSyncExternalStore(
    subscribe,
    () => (contextual && stack.at(-1) === pathname ? (stack.at(-2) ?? null) : null),
    () => null,
  );

  return (
    <Link
      href={href}
      className="-my-2 -ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md px-1 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      onClick={(event) => {
        if (from && window.history.length > 1) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      <ArrowLeft className="size-4" aria-hidden />
      {from ? labelFor(from) : label}
    </Link>
  );
}
