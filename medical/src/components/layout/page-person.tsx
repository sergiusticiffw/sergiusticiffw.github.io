"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

const PROFILE_PATH = /^\/profiles\/([0-9a-f-]{36})(?:\/|$)/i;

type PagePerson = { path: string; profileId: string };

let current: PagePerson | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(next: PagePerson | null) {
  current = next;
  for (const listener of listeners) listener();
}

/** Tells the header whose page this is when the URL does not say it. */
export function PagePersonMarker({ path, profileId }: PagePerson) {
  useEffect(() => {
    const entry = { path, profileId };
    publish(entry);
    return () => {
      if (current === entry) publish(null);
    };
  }, [path, profileId]);
  return null;
}

/** Id of the person whose records are on screen, if any. */
export function usePagePersonId() {
  const pathname = usePathname();
  const marked = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const fromPath = pathname.match(PROFILE_PATH)?.[1];
  if (fromPath) return fromPath.toLowerCase();
  return marked?.path === pathname ? marked.profileId.toLowerCase() : null;
}
