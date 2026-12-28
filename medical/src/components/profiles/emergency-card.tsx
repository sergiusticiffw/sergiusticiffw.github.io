"use client";

import { Phone, Siren, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  allergyLabel,
  telHref,
  type EmergencyExtras,
} from "@/lib/emergency";

export type EmergencyInfo = EmergencyExtras & {
  blood_type: string | null;
  allergies: string | null;
  chronic_conditions: string | null;
  emergency_notes: string | null;
};

type Contact = { label: string; name: string | null; phone: string | null };

function contactsOf(info: EmergencyInfo): Contact[] {
  return [
    {
      label: "Contact de urgență",
      name: info.emergency_contact_name ?? null,
      phone: info.emergency_contact_phone ?? null,
    },
    {
      label: "Medic de familie",
      name: info.family_doctor ?? null,
      phone: info.family_doctor_phone ?? null,
    },
  ].filter((contact) => contact.name || contact.phone);
}

function Row({
  label,
  children,
  emphasis = false,
  muted = false,
}: {
  label: string;
  children: ReactNode;
  emphasis?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt
        className={
          emphasis
            ? "flex items-center gap-1.5 text-sm font-semibold text-warning"
            : "text-sm font-medium text-muted-foreground"
        }
      >
        {emphasis ? <TriangleAlert className="size-4 shrink-0" aria-hidden /> : null}
        {label}
      </dt>
      <dd className={`text-base whitespace-pre-wrap ${muted ? "text-muted-foreground italic" : ""}`}>
        {children}
      </dd>
    </div>
  );
}

export function hasEmergencyInfo(info: EmergencyInfo) {
  return Boolean(
    info.blood_type ||
      info.allergies ||
      info.no_known_allergies ||
      info.chronic_conditions ||
      info.emergency_notes ||
      contactsOf(info).length > 0,
  );
}

/**
 * The first thing a doctor or a parent in an emergency needs. Everything here
 * is entered by the family and says so; nothing is inferred or verified.
 */
export function EmergencyCard({
  info,
  personName,
  personMeta,
  weight = null,
  onEdit,
}: {
  info: EmergencyInfo;
  personName: string;
  personMeta?: string;
  weight?: string | null;
  onEdit?: () => void;
}) {
  const [mode, setMode] = useState(false);
  const contacts = contactsOf(info);
  const allergyUnknown = !info.allergies?.trim() && !info.no_known_allergies;

  if (!hasEmergencyInfo(info)) {
    return (
      <section
        aria-labelledby="emergency-heading"
        className="flex flex-col gap-2 rounded-xl border border-dashed p-4"
      >
        <h2 id="emergency-heading" className="text-base font-semibold">
          Fișă de urgență
        </h2>
        <p className="text-base text-muted-foreground">
          Alergii, grupa de sânge și contactul de urgență nu sunt completate încă.
        </p>
        {onEdit ? (
          <Button type="button" variant="outline" className="sm:w-fit" onClick={onEdit}>
            Completează fișa
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="emergency-heading"
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="emergency-heading" className="text-base font-semibold">
          Fișă de urgență
        </h2>
        {info.blood_type ? (
          <p className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            <span className="sr-only">Grupa de sânge: </span>
            {info.blood_type}
          </p>
        ) : null}
      </div>
      <dl className="flex flex-col gap-3">
        <Row label="Alergii" emphasis={Boolean(info.allergies?.trim())} muted={allergyUnknown}>
          {allergyLabel(info)}
        </Row>
        {info.chronic_conditions ? (
          <Row label="Afecțiuni cronice">{info.chronic_conditions}</Row>
        ) : null}
        {weight ? <Row label="Ultima greutate">{weight}</Row> : null}
        {info.emergency_notes ? (
          <Row label="Note de urgență">{info.emergency_notes}</Row>
        ) : null}
        {contacts.map((contact) => {
          const href = telHref(contact.phone);
          return (
            <div key={contact.label} className="flex flex-col gap-0.5">
              <dt className="text-sm font-medium text-muted-foreground">{contact.label}</dt>
              <dd className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {contact.name ? <span className="block text-base">{contact.name}</span> : null}
                  {contact.phone ? (
                    <span className="block text-sm text-muted-foreground">{contact.phone}</span>
                  ) : null}
                </span>
                {href ? (
                  <a
                    href={href}
                    aria-label={`Sună ${contact.name ?? contact.label}`}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium text-primary hover:bg-muted"
                  >
                    <Phone className="size-4" aria-hidden />
                    Sună
                  </a>
                ) : null}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="text-xs text-muted-foreground">
        Completat de familie. Nu este verificat de un medic.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="destructive" onClick={() => setMode(true)}>
          <Siren aria-hidden />
          Mod urgență
        </Button>
        {onEdit ? (
          <Button type="button" variant="outline" onClick={onEdit}>
            Modifică fișa
          </Button>
        ) : null}
      </div>
      <EmergencyMode
        open={mode}
        onClose={() => setMode(false)}
        info={info}
        personName={personName}
        personMeta={personMeta}
        weight={weight}
        contacts={contacts}
      />
    </section>
  );
}

function EmergencyMode({
  open,
  onClose,
  info,
  personName,
  personMeta,
  weight,
  contacts,
}: {
  open: boolean;
  onClose: () => void;
  info: EmergencyInfo;
  personName: string;
  personMeta?: string;
  weight: string | null;
  contacts: Contact[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const items: [string, string][] = [
    ["Grupa de sânge", info.blood_type || "Necompletat"],
    ["Alergii", allergyLabel(info)],
    ["Afecțiuni cronice", info.chronic_conditions || "Necompletat"],
    ...(weight ? ([["Greutate", weight]] as [string, string][]) : []),
    ...(info.emergency_notes ? ([["Note", info.emergency_notes]] as [string, string][]) : []),
  ];

  return (
    <dialog
      ref={ref}
      aria-label={`Mod urgență: ${personName}`}
      className="m-0 h-dvh max-h-dvh w-full max-w-none overflow-y-auto border-0 bg-black p-0 text-white"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open ? (
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold tracking-widest text-yellow-300 uppercase">
                Urgență
              </p>
              <h2 className="text-3xl font-bold">{personName}</h2>
              {personMeta ? <p className="text-xl text-neutral-200">{personMeta}</p> : null}
            </div>
            <button
              type="button"
              aria-label="Închide modul urgență"
              className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-white"
              onClick={onClose}
            >
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <dl className="flex flex-col gap-4">
            {items.map(([label, value]) => (
              <div key={label} className="border-t border-neutral-600 pt-3">
                <dt className="text-base font-semibold text-yellow-300">{label}</dt>
                <dd className="text-2xl leading-snug font-semibold whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
          {contacts.map((contact) => {
            const href = telHref(contact.phone);
            const body = (
              <>
                <span className="block text-base font-semibold">{contact.label}</span>
                <span className="block text-2xl font-bold">{contact.name ?? contact.phone}</span>
                {contact.name && contact.phone ? (
                  <span className="block text-xl">{contact.phone}</span>
                ) : null}
              </>
            );
            return href ? (
              <a
                key={contact.label}
                href={href}
                className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-black"
              >
                <span className="min-w-0">{body}</span>
                <Phone className="size-7 shrink-0" aria-hidden />
              </a>
            ) : (
              <div key={contact.label} className="rounded-xl border-2 border-white px-4 py-3">
                {body}
              </div>
            );
          })}
          <p className="text-sm text-neutral-300">
            Informații completate de familie, neverificate de un medic.
          </p>
        </div>
      ) : null}
    </dialog>
  );
}
