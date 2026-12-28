import { Suspense } from "react";
import Link from "next/link";

import { BiometricLockGate } from "@/components/auth/biometric-lock-gate";
import { AddProvider } from "@/components/layout/add-provider";
import { AppNav } from "@/components/layout/app-nav";
import { NavigationHistory } from "@/components/layout/back-link";
import { AppointmentReminders } from "@/components/layout/appointment-reminders";
import { DriveReconnectBanner } from "@/components/layout/drive-reconnect-banner";
import { NavigationLoader } from "@/components/layout/navigation-loader";
import { OfflineSync } from "@/components/layout/offline-sync";
import { PersonSwitcher } from "@/components/layout/person-switcher";
import { canWrite, getPageFamilyAccess, getPageUser, requireProfileWriter } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyPeople } from "@/lib/people";

/** Auth shell streams behind Suspense; navigations into (app) may block. */
export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full flex-1 items-center justify-center text-sm text-muted-foreground">
          Se încarcă…
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}

async function AppShell({ children }: { children: React.ReactNode }) {
  const [user, family] = await Promise.all([
    getPageUser(),
    getPageFamilyAccess(),
  ]);
  const people = family.familyId
    ? (await loadFamilyPeople(family.familyId)).people.map((person) => ({
        id: person.id,
        display_name: person.display_name,
      }))
    : [];

  let writable: typeof people = [];
  let driveConnected = false;
  if (family.familyId && canWrite(family.role) && people.length > 0) {
    const supabase = await createClient();
    const [connection, allowed] = await Promise.all([
      supabase
        .from("google_drive_connections")
        .select("family_id")
        .eq("family_id", family.familyId)
        .maybeSingle(),
      family.role === "admin"
        ? Promise.resolve(people)
        : Promise.all(
            people.map(async (person) =>
              (await requireProfileWriter(person.id)).familyId ? person : null,
            ),
          ).then((list) => list.filter((person) => person !== null)),
    ]);
    driveConnected = Boolean(connection.data);
    writable = allowed;
  }

  return (
    <BiometricLockGate userId={user.id} email={user.email}>
      <OfflineSync userId={user.id} />
      <AddProvider
        people={writable}
        driveConnected={driveConnected}
        canConnectDrive={family.role === "admin"}
      >
      <Suspense fallback={null}>
        <NavigationHistory />
      </Suspense>
      <div className="flex min-h-full flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-2 px-4">
            <Link
              href="/"
              prefetch
              className="shrink-0 text-base font-semibold"
            >
              Dosar medical
            </Link>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
              <PersonSwitcher people={people} />
              <Link
                href="/profile"
                prefetch
                className="hidden max-w-48 truncate text-sm text-muted-foreground hover:text-foreground sm:inline"
              >
                {user.email}
              </Link>
            </div>
          </div>
        </header>
        <Suspense fallback={null}>
          <DriveReconnectBanner />
        </Suspense>
        <Suspense fallback={null}>
          <AppointmentReminders />
        </Suspense>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-4 pb-24 sm:py-6 sm:pb-24">
          {children}
        </main>
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>
        <Suspense
          fallback={
            <nav
              className="fixed inset-x-0 bottom-0 z-40 h-[calc(3.5rem+max(0.5rem,env(safe-area-inset-bottom)))] border-t bg-card/95"
              aria-hidden
            />
          }
        >
          <AppNav />
        </Suspense>
      </div>
      </AddProvider>
    </BiometricLockGate>
  );
}
