"use client";

import { CalendarPlus, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import {
  cloneAppointmentAsUpcoming,
  deleteHealthEntry,
  setAppointmentCancelled,
  setAppointmentDone,
} from "@/app/(app)/profiles/health-actions";
import {
  HealthEntryDialog,
  HealthField,
  localDateTime,
  todayValue,
  type HealthEntry,
} from "@/components/profiles/health-entry-dialog";
import type { CapturePrefill } from "@/components/profiles/home-upload";
import { LabTrendChart } from "@/components/profiles/lab-history";
import { CaptureDialog } from "@/components/profiles/profile-entries";
import { SourceBadge } from "@/components/records/source-badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { parseBloodPressure } from "@/lib/chart-scale";
import { formatShortDate } from "@/lib/format";
import type { Appointment, HealthData, Measurement } from "@/lib/health-types";
import { buildIcs } from "@/lib/ics";
import type { LabSeries } from "@/lib/labs";
import { MEASUREMENT_LABELS } from "@/lib/validation/health";

type HealthKind = HealthEntry["kind"];

const DELETE_TITLES: Record<HealthKind, string> = {
  appointment: "Ștergi programarea?",
  vaccination: "Ștergi vaccinul?",
  measurement: "Ștergi măsurătoarea?",
};

const VISIBLE_ROWS = 4;

function tomorrowValue() {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

export function appointmentWhen(value: string) {
  return new Date(value).toLocaleString("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Chisinau",
  });
}

type AppointmentStatusKind = "upcoming" | "done" | "cancelled" | "overdue";

const STATUS_BADGE_CLASS: Record<AppointmentStatusKind, string> = {
  upcoming: "bg-primary/10 text-primary",
  done: "bg-emerald-500/10 text-emerald-700",
  cancelled: "bg-destructive/10 text-destructive",
  overdue: "bg-muted text-muted-foreground",
};

const STATUS_LABEL: Record<AppointmentStatusKind, string> = {
  upcoming: "Viitoare",
  done: "Efectuată",
  cancelled: "Anulată",
  overdue: "Trecută",
};

function appointmentStatus(item: Appointment, now: number): AppointmentStatusKind {
  if (item.cancelled_at) return "cancelled";
  if (item.done_at) return "done";
  if (new Date(item.starts_at).getTime() < now) return "overdue";
  return "upcoming";
}

function downloadIcs(items: Appointment[], personName: string) {
  const content = buildIcs(
    items.map((item) => ({
      id: item.id,
      title: `${item.title} · ${personName}`,
      startsAt: item.starts_at,
      location: item.location,
      description: [item.doctor ? `Medic: ${item.doctor}` : null, item.notes]
        .filter(Boolean)
        .join("\n"),
    })),
  );
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = items.length === 1 ? "programare.ics" : "programari.ics";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RowShell({
  children,
  actions,
  onEdit,
  onDelete,
  canEdit,
  name,
  busy,
  muted = false,
}: {
  children: ReactNode;
  actions?: ReactNode;
  onEdit?: () => void;
  onDelete?: () => void;
  canEdit: boolean;
  name: string;
  busy: boolean;
  muted?: boolean;
}) {
  return (
    <li
      className={`flex flex-col gap-2 rounded-xl border p-3 ${
        muted ? "border-muted bg-muted/40 opacity-80" : "bg-card"
      }`}
    >
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">{children}</div>
        {canEdit && (onEdit || onDelete) ? (
          <div className="-my-2 -mr-2 flex shrink-0">
            {onEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`Editează ${name}`}
                onClick={onEdit}
              >
                <Pencil aria-hidden />
              </Button>
            ) : null}
            {onDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`Șterge ${name}`}
                onClick={onDelete}
              >
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </li>
  );
}

function TruncatedList({ empty, items }: { empty: string; items: ReactNode[] }) {
  const [expanded, setExpanded] = useState(false);
  const hidden = items.length - VISIBLE_ROWS;
  const shown = expanded || hidden <= 0 ? items : items.slice(0, VISIBLE_ROWS);

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">{shown}</ul>
      {hidden > 0 ? (
        <Button
          type="button"
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Arată mai puține" : `Arată toate (${items.length})`}
        </Button>
      ) : null}
    </div>
  );
}

function Subheading({ children }: { children: ReactNode }) {
  return (
    <h3 className="pt-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  );
}

function Section({
  id,
  title,
  onAdd,
  extra,
  children,
}: {
  id: string;
  title: string;
  onAdd?: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          {extra}
          {onAdd ? (
            <Button type="button" variant="outline" aria-label={`Adaugă: ${title}`} onClick={onAdd}>
              <Plus aria-hidden />
              Adaugă
            </Button>
          ) : null}
        </div>
      </div>
      {children}
    </section>
  );
}

type MeasurementSeries = LabSeries & { diastolic?: Map<string, number> };

function measurementSeries(items: Measurement[]): MeasurementSeries[] {
  const map = new Map<string, MeasurementSeries>();
  for (const item of items) {
    const value =
      item.value === null || item.value === undefined ? null : Number(item.value);
    const name =
      item.kind === "other" && item.label ? item.label : MEASUREMENT_LABELS[item.kind];
    const unit = item.unit ?? "";
    const key = `${item.kind}|${name}|${unit}`;
    let series = map.get(key);
    if (!series) {
      series = { key, name, unit, points: [] };
      if (item.kind === "blood_pressure") series.diastolic = new Map();
      map.set(key, series);
    }
    const pressure = series.diastolic ? parseBloodPressure(item.value_text) : null;
    if (pressure) series.diastolic?.set(item.id, pressure.diastolic);
    series.points.push({
      recordId: item.id,
      date: item.measured_on,
      value: pressure ? pressure.systolic : Number.isFinite(value) ? value : null,
      text: item.value_text,
      referenceMin: null,
      referenceMax: null,
      referenceText: null,
    });
  }
  return [...map.values()];
}

function seriesValue(series: MeasurementSeries, point: LabSeries["points"][number]) {
  const diastolic = series.diastolic?.get(point.recordId);
  const base =
    point.value === null
      ? (point.text ?? "—")
      : diastolic !== undefined
        ? `${point.value}/${diastolic}`
        : String(point.value);
  return series.unit ? `${base} ${series.unit}` : base;
}

export function HealthTracking({
  profileId,
  profileName,
  health,
  canEdit,
  driveConnected,
  canConnectDrive,
}: {
  profileId: string;
  profileName: string;
  health: HealthData;
  canEdit: boolean;
  driveConnected: boolean;
  canConnectDrive: boolean;
}) {
  const router = useRouter();
  const [entry, setEntry] = useState<HealthEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<{ kind: HealthKind; id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [cloning, setCloning] = useState<Appointment | null>(null);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [justDone, setJustDone] = useState<Appointment | null>(null);
  const [visit, setVisit] = useState<CapturePrefill | null>(null);
  const [now] = useState(() => Date.now());
  const cloneFormId = `health-clone-${profileId}`;

  if (!health.available) {
    return null;
  }

  async function run(action: () => Promise<{ error?: string }>) {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Nu s-a putut salva. Încearcă din nou.");
      return false;
    } finally {
      setPending(false);
    }
  }

  function askDelete(kind: HealthKind, id: string, label: string) {
    setDeleteError(null);
    setDeleting({ kind, id, label });
  }

  async function confirmDelete() {
    if (!deleting || pending) return;
    setPending(true);
    setDeleteError(null);
    try {
      const result = await deleteHealthEntry(deleting.kind, profileId, deleting.id);
      if (result.error) {
        setDeleteError(result.error);
        return;
      }
      setDeleting(null);
      router.refresh();
    } catch {
      setDeleteError("Nu s-a putut șterge. Încearcă din nou.");
    } finally {
      setPending(false);
    }
  }

  function closeClone() {
    if (pending) return;
    setCloning(null);
    setCloneError(null);
  }

  async function submitClone(formData: FormData) {
    if (!cloning || pending) return;
    const date = String(formData.get("date") ?? "");
    const time = String(formData.get("time") ?? "") || "09:00";
    const when = new Date(`${date}T${time}`);
    if (Number.isNaN(when.getTime())) {
      setCloneError("Data și ora nu sunt valide.");
      return;
    }
    if (when.getTime() < Date.now()) {
      setCloneError("Alege o dată și oră din viitor.");
      return;
    }
    setCloneError(null);
    const saved = await run(() =>
      cloneAppointmentAsUpcoming(profileId, cloning.id, when.toISOString()),
    );
    if (saved) setCloning(null);
  }

  function attachVisit(item: Appointment) {
    const prefill: CapturePrefill = {
      title: item.title,
      date: localDateTime(item.starts_at).date,
    };
    if (item.doctor) prefill.doctorName = item.doctor;
    if (item.location) prefill.clinicName = item.location;
    setJustDone(null);
    setVisit(prefill);
  }

  const byStartAsc = (a: Appointment, b: Appointment) => a.starts_at.localeCompare(b.starts_at);
  const byStartDesc = (a: Appointment, b: Appointment) => b.starts_at.localeCompare(a.starts_at);
  const withStatus = (status: AppointmentStatusKind) =>
    health.appointments.filter((item) => appointmentStatus(item, now) === status);
  const upcoming = withStatus("upcoming").sort(byStartAsc);
  const overdue = withStatus("overdue").sort(byStartDesc);
  const done = withStatus("done").sort(byStartDesc);
  const cancelled = withStatus("cancelled").sort(byStartDesc);
  const series = measurementSeries(health.measurements);

  function appointmentRows(items: Appointment[]) {
    return items.map((item) => {
      const status = appointmentStatus(item, now);
      const isCancelled = status === "cancelled";
      const locked = status === "done" || isCancelled;
      return (
        <RowShell
          key={item.id}
          name={item.title}
          canEdit={canEdit}
          busy={pending}
          muted={isCancelled}
          onEdit={locked ? undefined : () => setEntry({ kind: "appointment", item })}
          onDelete={() => askDelete("appointment", item.id, item.title)}
          actions={
            <>
              {canEdit && !isCancelled ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    if (item.done_at) {
                      setError(null);
                      setCloneError(null);
                      setCloning(item);
                      return;
                    }
                    void run(() => setAppointmentDone(profileId, item.id, true)).then(
                      (saved) => {
                        if (saved) setJustDone(item);
                      },
                    );
                  }}
                >
                  {item.done_at ? "Programează din nou" : "Efectuată"}
                </Button>
              ) : null}
              {canEdit && status === "done" ? (
                <Button type="button" variant="ghost" onClick={() => attachVisit(item)}>
                  <Paperclip aria-hidden />
                  Document
                </Button>
              ) : null}
              {status === "upcoming" ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => downloadIcs([item], profileName)}
                >
                  <CalendarPlus aria-hidden />
                  În calendar
                </Button>
              ) : null}
              {canEdit && (isCancelled || !item.done_at) ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    void run(() => setAppointmentCancelled(profileId, item.id, !item.cancelled_at))
                  }
                >
                  {isCancelled ? "Reactivează" : "Anulează"}
                </Button>
              ) : null}
            </>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className={`text-base font-medium ${isCancelled ? "text-muted-foreground line-through" : ""}`}>
              {item.title}
            </p>
            <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
              {STATUS_LABEL[status]}
            </span>
            {item.source === "document" ? <SourceBadge source="document" /> : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {[appointmentWhen(item.starts_at), item.doctor, item.location].filter(Boolean).join(" · ")}
          </p>
          {item.notes ? <p className="text-sm text-muted-foreground">{item.notes}</p> : null}
        </RowShell>
      );
    });
  }

  const adder = (kind: HealthKind) => (canEdit ? () => setEntry({ kind }) : undefined);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs text-muted-foreground">
        Informații notate de familie, neverificate de un medic.
      </p>
      {error && !cloning ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {justDone ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <p className="text-sm">
            „{justDone.title}” a fost marcată ca efectuată. Vrei să atașezi documentul vizitei?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => attachVisit(justDone)}>
              <Paperclip aria-hidden />
              Atașează documentul
            </Button>
            <Button type="button" variant="ghost" onClick={() => setJustDone(null)}>
              Mai târziu
            </Button>
          </div>
        </div>
      ) : null}

      <Section
        id={`appointments-${profileId}`}
        title="Programări"
        onAdd={adder("appointment")}
        extra={
          upcoming.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Exportă programările viitoare în calendar"
              title="Exportă în calendar (.ics)"
              onClick={() => downloadIcs(upcoming, profileName)}
            >
              <CalendarPlus aria-hidden />
            </Button>
          ) : null
        }
      >
        {health.appointments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nicio programare.</p>
        ) : (
          (
            [
              ["Viitoare", upcoming],
              ["Trecute", overdue],
              ["Efectuate", done],
              ["Anulate", cancelled],
            ] as const
          ).map(([label, items]) =>
            items.length > 0 ? (
              <div key={label} className="flex flex-col gap-2">
                <Subheading>{label}</Subheading>
                <TruncatedList empty="" items={appointmentRows(items)} />
              </div>
            ) : null,
          )
        )}
      </Section>

      <Section id={`vaccinations-${profileId}`} title="Vaccinuri" onAdd={adder("vaccination")}>
        <TruncatedList
          empty="Nicio vaccinare notată."
          items={health.vaccinations.map((item) => (
            <RowShell
              key={item.id}
              name={item.vaccine_name}
              canEdit={canEdit}
              busy={pending}
              onEdit={() => setEntry({ kind: "vaccination", item })}
              onDelete={() => askDelete("vaccination", item.id, item.vaccine_name)}
            >
              <p className="text-base font-medium">
                {item.vaccine_name}
                {item.dose_label ? ` · ${item.dose_label}` : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                {[
                  formatShortDate(item.given_on),
                  item.administered_by,
                  item.lot_number ? `lot ${item.lot_number}` : null,
                  item.next_due_on ? `următoarea ${formatShortDate(item.next_due_on)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {item.source === "document" ? <SourceBadge source="document" /> : null}
            </RowShell>
          ))}
        />
      </Section>

      <Section id={`measurements-${profileId}`} title="Măsurători" onAdd={adder("measurement")}>
        <TruncatedList
          empty="Nicio măsurătoare notată."
          items={series.map((item) => {
            const latest = item.points[0];
            return (
              <li key={item.key} className="rounded-xl border bg-card">
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium">{item.name}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {formatShortDate(latest.date)}
                        {item.points.length > 1 ? ` · ${item.points.length} valori` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-base font-semibold">
                      {seriesValue(item, latest)}
                    </span>
                    <DisclosureChevron />
                  </summary>
                  <div className="flex flex-col gap-2 border-t px-3 py-3">
                    <LabTrendChart
                      series={item}
                      secondary={item.diastolic}
                      labels={item.diastolic ? ["Sistolică", "Diastolică"] : undefined}
                    />
                    <ul className="flex flex-col text-sm">
                      {item.points.map((point) => (
                        <li
                          key={point.recordId}
                          className="flex min-h-11 items-center justify-between gap-2 border-t first:border-t-0"
                        >
                          <span className="min-w-0 truncate">
                            {formatShortDate(point.date) ?? "Fără dată"} · {seriesValue(item, point)}
                          </span>
                          {canEdit ? (
                            <span className="flex shrink-0">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={pending}
                                aria-label={`Editează valoarea din ${point.date ?? "fără dată"}`}
                                onClick={() =>
                                  setEntry({
                                    kind: "measurement",
                                    item: health.measurements.find((m) => m.id === point.recordId),
                                  })
                                }
                              >
                                <Pencil aria-hidden />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={pending}
                                aria-label={`Șterge valoarea din ${point.date ?? "fără dată"}`}
                                onClick={() =>
                                  askDelete(
                                    "measurement",
                                    point.recordId,
                                    [item.name, formatShortDate(point.date), seriesValue(item, point)]
                                      .filter(Boolean)
                                      .join(" · "),
                                  )
                                }
                              >
                                <Trash2 aria-hidden />
                              </Button>
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </li>
            );
          })}
        />
      </Section>

      <HealthEntryDialog profileId={profileId} entry={entry} onClose={() => setEntry(null)} />

      <CaptureDialog
        open={visit !== null}
        onClose={() => setVisit(null)}
        profileId={profileId}
        profileName={profileName}
        driveConnected={driveConnected}
        canConnectDrive={canConnectDrive}
        prefill={visit ?? undefined}
      />

      <FormDialog
        open={cloning !== null}
        title="Programează din nou"
        pending={pending}
        onClose={closeClone}
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={closeClone}>
              Renunță
            </Button>
            <Button
              type="button"
              loading={pending}
              onClick={() => {
                const form = document.getElementById(cloneFormId);
                if (form instanceof HTMLFormElement && form.reportValidity()) {
                  void submitClone(new FormData(form));
                }
              }}
            >
              {pending ? "Se salvează…" : "Creează"}
            </Button>
          </>
        }
      >
        {cloning ? (
          <form
            key={cloning.id}
            id={cloneFormId}
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submitClone(new FormData(event.currentTarget));
            }}
          >
            <p className="text-sm text-muted-foreground">
              Se creează o programare nouă după{" "}
              <span className="font-medium text-foreground">{cloning.title}</span>. Cea veche
              rămâne efectuată.
            </p>
            {cloneError || error ? (
              <p role="alert" className="text-sm text-destructive">
                {cloneError ?? error}
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <HealthField id={`${cloneFormId}-date`} label="Data" required>
                <Input
                  id={`${cloneFormId}-date`}
                  name="date"
                  type="date"
                  required
                  min={todayValue()}
                  defaultValue={tomorrowValue()}
                />
              </HealthField>
              <HealthField id={`${cloneFormId}-time`} label="Ora">
                <Input
                  id={`${cloneFormId}-time`}
                  name="time"
                  type="time"
                  defaultValue={localDateTime(cloning.starts_at).time}
                />
              </HealthField>
            </div>
          </form>
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? DELETE_TITLES[deleting.kind] : "Ștergi?"}
        description={
          deleting ? (
            <>
              <span className="font-medium text-foreground">{deleting.label}</span>
              {" · "}
              Acțiunea nu poate fi anulată.
            </>
          ) : (
            "Acțiunea nu poate fi anulată."
          )
        }
        confirmLabel="Șterge"
        pending={pending}
        error={deleteError}
        onConfirm={() => {
          void confirmDelete();
        }}
        onCancel={() => {
          if (!pending) {
            setDeleting(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}
