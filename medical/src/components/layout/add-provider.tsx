"use client";

import { Activity, CalendarPlus, ChevronRight, FilePlus2, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

import { HealthEntryDialog, type HealthEntry } from "@/components/profiles/health-entry-dialog";
import { CaptureDialog } from "@/components/profiles/profile-entries";
import { Avatar } from "@/components/ui/avatar";
import { Sheet } from "@/components/ui/sheet";

export type AddKind = "record" | "appointment" | "measurement";

type Person = { id: string; display_name: string };

const AddContext = createContext<((kind?: AddKind) => void) | null>(null);

export function useAdd() {
  return useContext(AddContext);
}

export const ADD_OPTIONS: { kind: AddKind; label: string; short: string; hint: string; icon: LucideIcon }[] = [
  { kind: "record", label: "Document sau notă", short: "Document", hint: "Poză, fișier sau o notă scrisă", icon: FilePlus2 },
  { kind: "appointment", label: "Programare", short: "Programare", hint: "O vizită viitoare la medic", icon: CalendarPlus },
  { kind: "measurement", label: "Măsurătoare", short: "Măsurătoare", hint: "Greutate, tensiune, temperatură", icon: Activity },
];

export function AddProvider({
  people,
  driveConnected,
  canConnectDrive,
  children,
}: {
  people: Person[];
  driveConnected: boolean;
  canConnectDrive: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const [wanted, setWanted] = useState<AddKind | null>(null);
  const [active, setActive] = useState<{ kind: AddKind; person: Person } | null>(null);

  const start = useCallback((kind: AddKind, person: Person) => {
    setOpen(false);
    setActive({ kind, person });
  }, []);

  const launch = useCallback(
    (kind?: AddKind) => {
      const onPage = pathname.match(/^\/profiles\/([^/]+)/)?.[1];
      const preset =
        people.find((person) => person.id === onPage) ??
        (people.length === 1 ? people[0] : undefined);
      if (kind && preset) {
        start(kind, preset);
        return;
      }
      setPersonId(preset?.id ?? null);
      setWanted(kind ?? null);
      setOpen(true);
    },
    [pathname, people, start],
  );

  const person = people.find((item) => item.id === personId) ?? null;
  const entry: HealthEntry | null =
    active && active.kind !== "record" ? { kind: active.kind } : null;

  if (people.length === 0) {
    return <>{children}</>;
  }

  return (
    <AddContext.Provider value={launch}>
      {children}
      <Sheet
        open={open}
        title={wanted ? (ADD_OPTIONS.find((o) => o.kind === wanted)?.label ?? "Adaugă") : "Adaugă"}
        onClose={() => setOpen(false)}
      >
        <div className="flex flex-col gap-2">
          <p id="add-person-label" className="text-sm font-medium text-muted-foreground">
            Pentru cine?
          </p>
          <div role="group" aria-labelledby="add-person-label" className="flex flex-wrap gap-2">
            {people.map((item) => {
              const selected = item.id === personId;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  className={`flex min-h-11 items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm ${
                    selected
                      ? "border-2 border-primary bg-primary/10 font-semibold"
                      : "border hover:bg-muted"
                  }`}
                  onClick={() => {
                    if (wanted) start(wanted, item);
                    else setPersonId(item.id);
                  }}
                >
                  <Avatar name={item.display_name} size="sm" />
                  {item.display_name}
                </button>
              );
            })}
          </div>
        </div>
        {wanted ? null : (
          <ul className="flex flex-col gap-2">
            {ADD_OPTIONS.map(({ kind, label, hint, icon: Icon }) => (
              <li key={kind}>
                <button
                  type="button"
                  disabled={!person}
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-background px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                  onClick={() => person && start(kind, person)}
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">{hint}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {active?.kind === "record" ? (
        <CaptureDialog
          open
          onClose={() => setActive(null)}
          profileId={active.person.id}
          profileName={active.person.display_name}
          driveConnected={driveConnected}
          canConnectDrive={canConnectDrive}
        />
      ) : null}
      {active && entry ? (
        <HealthEntryDialog
          profileId={active.person.id}
          entry={entry}
          onClose={() => setActive(null)}
        />
      ) : null}
    </AddContext.Provider>
  );
}

export function QuickActions() {
  const add = useAdd();
  if (!add) return null;
  return (
    <div role="group" aria-label="Acțiuni rapide" className="grid grid-cols-3 gap-2">
      {ADD_OPTIONS.map(({ kind, short, icon: Icon }) => (
        <button
          key={kind}
          type="button"
          className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-1 py-2 text-sm font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          onClick={() => add(kind)}
        >
          <Icon className="size-5 text-primary" aria-hidden />
          {short}
        </button>
      ))}
    </div>
  );
}
