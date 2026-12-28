"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type ReactNode } from "react";

import { addHealthEntry, updateHealthEntry } from "@/app/(app)/profiles/health-actions";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { parseBloodPressure } from "@/lib/chart-scale";
import type { Appointment, Measurement, Vaccination } from "@/lib/health-types";
import {
  MEASUREMENT_DEFAULT_UNITS,
  MEASUREMENT_KINDS,
  MEASUREMENT_LABELS,
  type MeasurementKind,
} from "@/lib/validation/health";

type HealthKind = HealthEntry["kind"];

const DIALOG_TITLES: Record<HealthKind, string> = {
  appointment: "Programare nouă",
  vaccination: "Vaccin nou",
  measurement: "Măsurătoare nouă",
};

const EDIT_TITLES: Record<HealthKind, string> = {
  appointment: "Editează programarea",
  vaccination: "Editează vaccinul",
  measurement: "Editează măsurătoarea",
};

export type HealthEntry =
  | { kind: "appointment"; item?: Appointment }
  | { kind: "vaccination"; item?: Vaccination }
  | { kind: "measurement"; item?: Measurement };

export function todayValue() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

/** Date and time inputs in the browser's zone, matching how new appointments are read. */
export function localDateTime(value: string) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function HealthField({
  id,
  label,
  required,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      {children}
    </div>
  );
}

export function HealthEntryDialog({
  profileId,
  entry,
  onClose,
}: {
  profileId: string;
  entry: HealthEntry | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    setError(null);
    onClose();
  }

  async function submit() {
    const form = formRef.current;
    if (!entry || !form || pending || !form.reportValidity()) {
      return;
    }
    const data = new FormData(form);
    data.set("profileId", profileId);
    if (entry.item) {
      data.set("id", entry.item.id);
    }
    if (entry.kind === "appointment") {
      const date = String(data.get("date") ?? "");
      const time = String(data.get("time") ?? "") || "09:00";
      const when = new Date(`${date}T${time}`);
      data.set("startsAt", Number.isNaN(when.getTime()) ? "" : when.toISOString());
    }
    if (entry.kind === "measurement" && data.get("measurementKind") === "blood_pressure") {
      data.set("value", `${data.get("systolic")}/${data.get("diastolic")}`);
    }
    setPending(true);
    setError(null);
    try {
      const result = entry.item
        ? await updateHealthEntry(entry.kind, data)
        : await addHealthEntry(entry.kind, data);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    } catch {
      setError("Nu s-a putut salva. Încearcă din nou.");
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={entry !== null}
      title={entry ? (entry.item ? EDIT_TITLES : DIALOG_TITLES)[entry.kind] : ""}
      pending={pending}
      onClose={close}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={close}>
            Renunță
          </Button>
          <Button type="button" loading={pending} onClick={() => void submit()}>
            {pending ? "Se salvează…" : "Salvează"}
          </Button>
        </>
      }
    >
      {entry ? (
        <form
          key={`${entry.kind}-${entry.item?.id ?? "new"}`}
          ref={formRef}
          id={formId}
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <EntryFields entry={entry} formId={formId} />
          <HealthField id={`${formId}-notes`} label="Notă (opțional)">
            <Textarea
              id={`${formId}-notes`}
              name="notes"
              maxLength={1000}
              className="min-h-20"
              defaultValue={entry.item?.notes ?? ""}
            />
          </HealthField>
        </form>
      ) : null}
    </FormDialog>
  );
}

function EntryFields({ entry, formId }: { entry: HealthEntry; formId: string }) {
  const [measurementKind, setMeasurementKind] = useState<MeasurementKind>(
    entry.kind === "measurement" ? (entry.item?.kind ?? "weight") : "weight",
  );
  const id = (name: string) => `${formId}-${name}`;
  const text = (
    name: string,
    label: string,
    max: number,
    value: string | null | undefined,
    options: { required?: boolean; placeholder?: string } = {},
  ) => (
    <HealthField id={id(name)} label={label} required={options.required}>
      <Input
        id={id(name)}
        name={name}
        required={options.required}
        maxLength={max}
        autoComplete="off"
        placeholder={options.placeholder}
        defaultValue={value ?? ""}
      />
    </HealthField>
  );
  const date = (name: string, label: string, value: string, required = false) => (
    <HealthField id={id(name)} label={label} required={required}>
      <Input id={id(name)} name={name} type="date" required={required} defaultValue={value} />
    </HealthField>
  );

  if (entry.kind === "appointment") {
    const item = entry.item;
    const when = item ? localDateTime(item.starts_at) : null;
    return (
      <>
        {text("title", "Titlu", 160, item?.title, { required: true, placeholder: "ex. Control cardiologie" })}
        <div className="grid grid-cols-2 gap-2">
          {date("date", "Data", when?.date ?? todayValue(), true)}
          <HealthField id={id("time")} label="Ora">
            <Input id={id("time")} name="time" type="time" defaultValue={when?.time ?? "09:00"} />
          </HealthField>
        </div>
        {text("doctor", "Medic", 160, item?.doctor)}
        {text("location", "Loc", 200, item?.location)}
      </>
    );
  }

  if (entry.kind === "vaccination") {
    const item = entry.item;
    return (
      <>
        {text("vaccineName", "Vaccin", 160, item?.vaccine_name, { required: true })}
        <div className="grid grid-cols-2 gap-2">
          {date("givenOn", "Data", item?.given_on ?? todayValue(), true)}
          {text("doseLabel", "Doza", 80, item?.dose_label, { placeholder: "ex. doza 2" })}
        </div>
        {text("lotNumber", "Lot", 80, item?.lot_number)}
        {text("administeredBy", "Administrat de", 160, item?.administered_by)}
        {date("nextDueOn", "Următoarea doză (dacă ți-a spus medicul)", item?.next_due_on ?? "")}
      </>
    );
  }

  const item = entry.item;
  const same = item?.kind === measurementKind ? item : undefined;
  const pressure = parseBloodPressure(same?.value_text);
  const unitField = (
    <HealthField id={id("unit")} label="Unitate">
      <Input
        key={measurementKind}
        id={id("unit")}
        name="unit"
        maxLength={20}
        autoComplete="off"
        defaultValue={same ? (same.unit ?? "") : MEASUREMENT_DEFAULT_UNITS[measurementKind]}
      />
    </HealthField>
  );

  return (
    <>
      <HealthField id={id("kind")} label="Tip">
        <Select
          id={id("kind")}
          name="measurementKind"
          value={measurementKind}
          onChange={(event) => setMeasurementKind(event.target.value as MeasurementKind)}
        >
          {MEASUREMENT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {MEASUREMENT_LABELS[kind]}
            </option>
          ))}
        </Select>
      </HealthField>
      {measurementKind === "other" ? text("label", "Denumire", 80, same?.label) : null}
      {measurementKind === "blood_pressure" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <HealthField id={id("systolic")} label="Sistolică" required>
              <Input
                id={id("systolic")}
                name="systolic"
                type="number"
                inputMode="numeric"
                required
                min={50}
                max={300}
                placeholder="120"
                defaultValue={pressure?.systolic ?? ""}
              />
            </HealthField>
            <HealthField id={id("diastolic")} label="Diastolică" required>
              <Input
                id={id("diastolic")}
                name="diastolic"
                type="number"
                inputMode="numeric"
                required
                min={30}
                max={200}
                placeholder="80"
                defaultValue={pressure?.diastolic ?? ""}
              />
            </HealthField>
          </div>
          {unitField}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <HealthField id={id("value")} label="Valoare" required>
            <Input
              key={measurementKind}
              id={id("value")}
              name="value"
              required
              maxLength={40}
              autoComplete="off"
              inputMode="decimal"
              defaultValue={
                same
                  ? (same.value_text ?? (same.value === null ? "" : String(same.value)))
                  : ""
              }
            />
          </HealthField>
          {unitField}
        </div>
      )}
      {date("measuredOn", "Data", item?.measured_on ?? todayValue(), true)}
    </>
  );
}
