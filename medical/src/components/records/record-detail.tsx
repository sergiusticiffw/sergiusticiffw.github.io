"use client";

import { Eye, EyeOff, FlaskConical, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { addRecordLabs } from "@/app/(app)/profiles/record-actions";
import { DeleteRecordButton } from "@/components/profiles/delete-record-button";
import { DocumentGallery } from "@/components/profiles/document-preview";
import { EditRecordButton } from "@/components/profiles/edit-record-button";
import { LabRowsEditor } from "@/components/profiles/lab-rows-editor";
import { CategoryIcon } from "@/components/records/category-icon";
import { ShareFilesButton } from "@/components/records/share-files-button";
import { SourceBadge } from "@/components/records/source-badge";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";
import { FormDialog } from "@/components/ui/form-dialog";
import { formatBirthDate, hasIdnpInText, maskIdnpInText } from "@/lib/format";
import { parseLabText } from "@/lib/lab-parser";
import { buildLabSeries, compareToReference, type LabResultRow } from "@/lib/labs";
import { parseRecordCategory } from "@/lib/record-category";
import type { FamilyRecord } from "@/lib/records";
import { foldText } from "@/lib/timeline";
import type { LabDraft } from "@/lib/validation/extraction";

const LONG_TEXT = 700;

function RecordText({ text }: { text: string }) {
  const [reveal, setReveal] = useState(false);
  const sensitive = hasIdnpInText(text);
  return (
    <div className="flex flex-col gap-2">
      {sensitive ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted pl-3 text-sm text-muted-foreground">
          <span>{reveal ? "IDNP vizibil" : "IDNP ascuns în text"}</span>
          <Button
            type="button"
            variant="ghost"
            aria-pressed={reveal}
            onClick={() => setReveal((value) => !value)}
          >
            {reveal ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {reveal ? "Ascunde" : "Arată"}
          </Button>
        </div>
      ) : null}
      <p className="text-base break-words whitespace-pre-wrap">
        {sensitive && !reveal ? maskIdnpInText(text) : text}
      </p>
    </div>
  );
}

function LabValues({ rows }: { rows: LabResultRow[] }) {
  const series = buildLabSeries(rows);
  if (series.length === 0) return null;
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {series.map((item) => {
        const point = item.points[0];
        const comparison = compareToReference(point);
        const reference =
          point.referenceText ??
          (point.referenceMin !== null && point.referenceMax !== null
            ? `${point.referenceMin} - ${point.referenceMax}`
            : null);
        return (
          <li key={item.key} className="flex items-start justify-between gap-3 px-3 py-2.5">
            <span className="min-w-0">
              <span className="block font-medium">{item.name}</span>
              {reference ? (
                <span className="block text-xs text-muted-foreground">Interval: {reference}</span>
              ) : null}
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-semibold">
                {point.value ?? point.text} {item.unit}
              </span>
              {comparison === "above" || comparison === "below" ? (
                <span className="block text-xs text-muted-foreground">
                  {comparison === "above" ? "peste interval" : "sub interval"}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function AddLabsButton({ record }: { record: FamilyRecord }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<LabDraft[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const proposals = useMemo(() => {
    const existing = new Set(record.labs.map((lab) => foldText(lab.test_name)));
    return parseLabText(record.body).filter((row) => !existing.has(foldText(row.testName)));
  }, [record.body, record.labs]);
  const ready = rows.filter((row) => row.testName.trim() && row.result.trim());

  async function save() {
    setPending(true);
    setError(null);
    try {
      const result = await addRecordLabs(record.id, ready);
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Valorile nu au putut fi salvate. Încearcă din nou.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="sm:w-fit"
        onClick={() => {
          setRows([]);
          setError(null);
          setOpen(true);
        }}
      >
        <FlaskConical aria-hidden />
        {proposals.length > 0 ? `Verifică ${proposals.length} valori găsite` : "Adaugă valori"}
      </Button>
      <FormDialog
        open={open}
        title="Valori din analize"
        pending={pending}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Renunță
            </Button>
            <Button
              type="button"
              loading={pending}
              disabled={ready.length === 0}
              onClick={() => void save()}
            >
              {pending ? "Se salvează…" : `Salvează${ready.length ? ` (${ready.length})` : ""}`}
            </Button>
          </>
        }
      >
        {open ? (
          <>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <LabRowsEditor standalone proposals={proposals} onChange={setRows} />
          </>
        ) : null}
      </FormDialog>
    </>
  );
}

export function RecordDetail({
  record,
  canEdit,
}: {
  record: FamilyRecord;
  canEdit: boolean;
}) {
  const category = parseRecordCategory(
    record.category || (record.kind === "lab" ? "Analiză" : "Consultație"),
  );
  const labs = record.labs ?? [];
  const body = record.kind === "lab" && labs.length > 0 ? "" : record.body;
  const recommendations =
    record.recommendations && !body.includes(record.recommendations)
      ? record.recommendations
      : null;
  const collapse = record.kind === "document" && body.length > LONG_TEXT;
  const showLabs = labs.length > 0 || (canEdit && record.kind === "document" && category === "Analiză");

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <CategoryIcon category={category} small />
            <span>
              {category} · {record.date ? formatBirthDate(record.date) : "Fără dată"}
            </span>
          </div>
          {canEdit ? (
            <EditRecordButton
              kind={record.kind}
              id={record.id}
              title={record.editTitle || record.title}
              date={record.date ?? ""}
              body={record.editBody || (record.kind === "document" ? record.body : "")}
              category={record.category}
              doctorName={record.doctorName ?? ""}
              clinicName={record.clinicName ?? ""}
              specialty={record.specialty ?? ""}
              files={record.files}
            />
          ) : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{record.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/profiles/${record.profileId}`}
            aria-label={`Înregistrare a persoanei ${record.profileName}. Deschide profilul`}
            className="flex min-h-11 w-fit max-w-full items-center gap-2 rounded-full border bg-card py-1 pr-4 pl-1 text-sm font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Avatar name={record.profileName} size="sm" />
            <span className="truncate">{record.profileName}</span>
          </Link>
          <SourceBadge source={record.kind === "document" ? "document" : "manual"} showHint />
        </div>
      </header>

      {record.doctorName || record.clinicName || record.specialty ? (
        <dl className="grid gap-3 rounded-xl border bg-card p-3 text-sm sm:grid-cols-3">
          {record.doctorName ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Medic</dt>
              <dd className="text-base font-medium">{record.doctorName}</dd>
            </div>
          ) : null}
          {record.clinicName ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">
                {record.kind === "lab" ? "Laborator" : "Clinică"}
              </dt>
              <dd className="text-base font-medium">{record.clinicName}</dd>
            </div>
          ) : null}
          {record.specialty ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Specialitate</dt>
              <dd className="text-base font-medium">{record.specialty}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {record.files.length > 0 ? (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              {record.files.length === 1 ? "Fișier" : `Fișiere (${record.files.length})`}
            </h2>
            {record.files.length > 1 ? (
              <ShareFilesButton files={record.files} title={record.title} />
            ) : null}
          </div>
          <DocumentGallery
            layout="rows"
            files={record.files}
            renderAction={(file) => (
              <ShareFilesButton files={[file]} title={record.title} iconOnly />
            )}
          />
        </section>
      ) : null}

      {showLabs ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Valori din analize</h2>
          <LabValues rows={labs} />
          {canEdit && record.kind === "document" ? (
            <AddLabsButton record={{ ...record, labs }} />
          ) : null}
        </section>
      ) : null}

      {recommendations ? (
        <section className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Recomandările medicului</h2>
          <RecordText text={recommendations} />
        </section>
      ) : null}

      {body ? (
        collapse ? (
          <details className="group rounded-xl border bg-card">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-medium [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block">Text extras din document</span>
                <span className="block truncate text-sm font-normal text-muted-foreground group-open:hidden">
                  {maskIdnpInText(body.slice(0, 160)).replace(/\s+/g, " ")}
                </span>
              </span>
              <DisclosureChevron />
            </summary>
            <div className="border-t p-3">
              <RecordText text={body} />
            </div>
          </details>
        ) : (
          <RecordText text={body} />
        )
      ) : labs.length > 0 || recommendations ? null : (
        <p className="text-base text-muted-foreground">Nu există text salvat.</p>
      )}

      <Link
        href={`/assistant?record=${record.id}`}
        className="flex min-h-12 items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-base font-medium hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Sparkles className="size-5 shrink-0 text-primary" aria-hidden />
        Întreabă AI despre acest document
      </Link>

      {canEdit ? (
        <div className="mt-4 border-t pt-4 sm:w-48">
          <DeleteRecordButton
            kind={record.kind}
            id={record.id}
            withFiles={record.files.length > 0}
            afterHref="/records"
          />
        </div>
      ) : null}
    </div>
  );
}
