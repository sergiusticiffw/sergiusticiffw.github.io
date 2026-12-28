"use client";

import {
  Camera,
  FileText,
  FolderOpen,
  Loader2,
  NotebookPen,
  Plus,
  RotateCw,
  ScanText,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { createConsultation, loadKnownValues } from "@/app/(app)/profiles/record-actions";
import { detectDocument, saveDetectedDocument } from "@/app/(app)/profiles/scan-actions";
import { DriveConnectCta } from "@/components/layout/drive-connect-cta";
import { LabRowsEditor } from "@/components/profiles/lab-rows-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { prepareUploads } from "@/lib/client-image";
import {
  parseDocumentText,
  type DocumentSuggestions,
  type KnownValues,
} from "@/lib/document-parser";
import { ACCEPTED_FILE_TYPES, MAX_RECORD_FILES } from "@/lib/files";
import { parseLabText, type ParsedLab } from "@/lib/lab-parser";
import {
  DEFAULT_RECORD_CATEGORY,
  RECORD_CATEGORIES,
  type RecordCategory,
} from "@/lib/record-category";
import {
  emptyConsultation,
  MAX_EXTRACTED_TEXT,
  type Extraction,
  type LabDraft,
} from "@/lib/validation/extraction";

export type CaptureDraft = {
  category: RecordCategory;
  title: string;
  date: string;
  body: string;
  recommendations: string;
  doctorName: string;
  clinicName: string;
  specialty: string;
};

export type CapturePrefill = Partial<CaptureDraft>;

export type CaptureSaveAction = {
  label: string;
  disabled: boolean;
  loading: boolean;
  onSave: () => void;
};

type Picked = { key: number; file: File; preview: string | null };
type Field = keyof CaptureDraft;

const NO_KNOWN: KnownValues = { doctors: [], clinics: [], specialties: [] };

function todayInputValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function titleFromFile(file: File | undefined) {
  if (!file) {
    return "";
  }
  const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  // Camera and scanner names say nothing about the content.
  if (/^(img|image|dsc|pxl|photo|scan|screenshot|document|file|whatsapp)\b/i.test(name) || /^[\d\s]+$/.test(name)) {
    return "";
  }
  return name.slice(0, 160);
}

function autoTitle(draft: CaptureDraft) {
  const detail = draft.specialty.trim() || draft.doctorName.trim() || draft.clinicName.trim();
  return (detail ? `${draft.category} · ${detail}` : draft.category).slice(0, 160);
}

export function HomeUpload({
  profileId,
  profileName,
  driveConnected = true,
  canConnectDrive = false,
  prefill,
  onSaved,
  onSaveActionChange,
}: {
  profileId: string;
  profileName: string;
  driveConnected?: boolean;
  canConnectDrive?: boolean;
  prefill?: CapturePrefill;
  onSaved?: () => void;
  onSaveActionChange?: (action: CaptureSaveAction | null) => void;
}) {
  const uid = useId();
  const [mode, setMode] = useState<"pick" | "files" | "note">("pick");
  const [files, setFiles] = useState<Picked[]>([]);
  const [initial] = useState<CaptureDraft>(() => ({
    category: DEFAULT_RECORD_CATEGORY,
    title: "",
    date: todayInputValue(),
    body: "",
    recommendations: "",
    doctorName: "",
    clinicName: "",
    specialty: "",
    ...prefill,
  }));
  const [draft, setDraft] = useState<CaptureDraft>(initial);
  const [suggested, setSuggested] = useState<Set<Field>>(new Set());
  const [known, setKnown] = useState<KnownValues>(NO_KNOWN);
  const [labs, setLabs] = useState<LabDraft[]>([]);
  const [labProposals, setLabProposals] = useState<ParsedLab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [reading, setReading] = useState<{ current: number; total: number } | null>(null);
  const [saving, setSaving] = useState<{ current: number; total: number } | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [unread, setUnread] = useState<string[]>([]);
  const [readCount, setReadCount] = useState(0);

  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const touched = useRef<Set<Field>>(new Set(Object.keys(prefill ?? {}) as Field[]));
  const texts = useRef(new Map<number, string>());
  const shown = useRef(new Set<number>());
  const idnp = useRef("");
  const run = useRef(0);
  const keyRef = useRef(0);
  const primaryId = useRef<string | null>(null);
  const knownRef = useRef<KnownValues>(NO_KNOWN);
  const suggestedRef = useRef<Set<Field>>(new Set());
  const previews = useRef<string[]>([]);
  const saveRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let active = true;
    const urls = previews.current;
    void loadKnownValues()
      .then((values) => {
        if (active) {
          knownRef.current = values;
          setKnown(values);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      run.current += 1;
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  function edit<K extends Field>(field: K, value: CaptureDraft[K]) {
    touched.current.add(field);
    setDraft((current) => ({ ...current, [field]: value }));
    setSuggested((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  }

  function applyText(list: Picked[]) {
    const parts = list.flatMap((item) => {
      const value = texts.current.get(item.key);
      return value ? [{ item, value }] : [];
    });
    const text = parts.map((part) => part.value).join("\n\n").slice(0, MAX_EXTRACTED_TEXT);
    const body = parts
      .map((part) => (list.length > 1 ? `${part.item.file.name}\n${part.value}` : part.value))
      .join("\n\n")
      .slice(0, MAX_EXTRACTED_TEXT);
    const fresh = parts.filter((part) => !shown.current.has(part.item.key));
    shown.current = new Set(parts.map((part) => part.item.key));
    setReadCount(parts.length);
    const found: DocumentSuggestions = parseDocumentText(text, knownRef.current, todayInputValue());
    const applied = (Object.keys(found) as (keyof DocumentSuggestions)[]).filter(
      (field) => !touched.current.has(field),
    );
    const previous = suggestedRef.current;
    setDraft((current) => {
      const next = { ...current };
      for (const field of previous) {
        if (!touched.current.has(field)) {
          Object.assign(next, { [field]: initial[field] });
        }
      }
      if (!touched.current.has("body")) {
        next.body = body;
      } else if (fresh.length > 0) {
        // Keep what was typed and add the text read from the new files.
        next.body = [current.body.trim(), ...fresh.map((part) => part.value)]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, MAX_EXTRACTED_TEXT);
      }
      for (const field of applied) {
        Object.assign(next, { [field]: found[field] });
      }
      if (!touched.current.has("title")) {
        next.title = titleFromFile(list[0]?.file) || autoTitle(next);
      }
      return next;
    });
    suggestedRef.current = new Set(applied);
    setSuggested(suggestedRef.current);
    if (labs.length === 0) {
      setLabProposals(parseLabText(text));
    }
  }

  async function read(list: Picked[]) {
    const token = ++run.current;
    const pending = list.filter((item) => !texts.current.has(item.key));
    const missed: string[] = [];
    setUnread([]);
    for (const [index, item] of pending.entries()) {
      setReading({ current: index + 1, total: pending.length });
      try {
        const data = new FormData();
        data.append("file", item.file);
        const result = await detectDocument(data);
        if (token !== run.current) {
          return;
        }
        const text = result.extraction?.extractedText.trim() ?? "";
        if (result.error || !text) {
          missed.push(item.file.name);
          continue;
        }
        texts.current.set(item.key, text);
        if (!idnp.current && result.extraction?.idnp) {
          idnp.current = result.extraction.idnp;
        }
        if (result.matchedProfileId && result.matchedProfileId !== profileId && result.matchedName) {
          setNotice(
            `Documentul pare să fie al lui ${result.matchedName}. Se salvează la ${profileName}.`,
          );
        }
      } catch {
        if (token !== run.current) {
          return;
        }
        missed.push(item.file.name);
      }
    }
    if (token !== run.current) {
      return;
    }
    setReading(null);
    applyText(list);
    setUnread(missed);
  }

  async function takeFiles(chosen: File[]) {
    if (chosen.length === 0) {
      return;
    }
    setError(null);
    setNotice(null);
    if (files.length + savedCount + chosen.length > MAX_RECORD_FILES) {
      setError(`Poți alege cel mult ${MAX_RECORD_FILES} fișiere pe înregistrare.`);
      return;
    }
    run.current += 1;
    setReading(null);
    setPreparing(true);
    try {
      const prepared = await prepareUploads(chosen);
      if (prepared.error) {
        setError(prepared.error);
      }
      const added = prepared.files.map((file) => {
        const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
        if (preview) previews.current.push(preview);
        keyRef.current += 1;
        return { key: keyRef.current, file, preview };
      });
      if (added.length === 0) {
        return;
      }
      const next = [...files, ...added];
      setFiles(next);
      setMode("files");
      if (!touched.current.has("title")) {
        setDraft((current) => ({
          ...current,
          title: titleFromFile(next[0]?.file) || autoTitle(current),
        }));
      }
      if (!primaryId.current) {
        void read(next);
      }
    } catch {
      setError("Fișierele nu au putut fi pregătite. Încearcă din nou.");
    } finally {
      setPreparing(false);
    }
  }

  function removeFile(key: number) {
    const next = files.filter((item) => item.key !== key);
    texts.current.delete(key);
    setFiles(next);
    if (next.length === 0 && !primaryId.current) {
      run.current += 1;
      setReading(null);
      setMode("pick");
      setNotice(null);
      setSuggested(new Set());
      setLabProposals([]);
      setLabs([]);
      idnp.current = "";
      setUnread([]);
      setReadCount(0);
      shown.current = new Set();
      const previous = suggestedRef.current;
      setDraft((current) => {
        const reset = { ...current };
        for (const field of previous) {
          if (!touched.current.has(field)) {
            Object.assign(reset, { [field]: initial[field] });
          }
        }
        if (!touched.current.has("body")) reset.body = initial.body;
        if (!touched.current.has("title")) reset.title = initial.title;
        return reset;
      });
      suggestedRef.current = new Set();
      return;
    }
    if (reading) {
      void read(next);
    } else if (!primaryId.current) {
      setUnread(next.filter((item) => !texts.current.has(item.key)).map((item) => item.file.name));
      applyText(next);
    }
  }

  async function onSave() {
    if (saving || preparing || reading) {
      return;
    }
    const title = draft.title.trim();
    if (!title) {
      setError("Titlul este obligatoriu.");
      return;
    }
    if (!draft.date) {
      setError("Data este obligatorie.");
      return;
    }
    const reviewedLabs = draft.category === "Analiză" ? labs : [];
    setError(null);

    if (mode === "note") {
      const data = new FormData();
      data.set("profileId", profileId);
      data.set("category", draft.category);
      data.set("title", title);
      data.set("consultationDate", draft.date);
      data.set("doctorName", draft.doctorName);
      data.set("clinicName", draft.clinicName);
      data.set("specialty", draft.specialty);
      data.set("summary", draft.body);
      data.set("recommendations", draft.recommendations);
      data.set("labRows", JSON.stringify(reviewedLabs));
      setSaving({ current: 1, total: 1 });
      try {
        const result = await createConsultation({}, data);
        if (result.saved) {
          onSaved?.();
        } else {
          setError(result.error ?? "Înregistrarea nu a putut fi salvată.");
        }
      } catch {
        setError("Înregistrarea nu a putut fi salvată. Încearcă din nou.");
      } finally {
        setSaving(null);
      }
      return;
    }

    if (!driveConnected) {
      setError("Conectează Google Drive înainte să salvezi fișiere.");
      return;
    }
    run.current += 1;
    setReading(null);
    const consultation = {
      ...emptyConsultation(),
      doctorName: draft.doctorName.trim(),
      clinicName: draft.clinicName.trim(),
      specialty: draft.specialty.trim(),
      consultationDate: draft.date,
      recommendations: draft.recommendations.trim(),
    };
    const body = (draft.body.trim() || title).slice(
      0,
      MAX_EXTRACTED_TEXT,
    );
    const payload: Extraction = {
      idnp: idnp.current,
      extractedText: body,
      consultation,
      labTests: reviewedLabs,
    };
    const total = savedCount + files.length;
    let done = 0;
    try {
      for (const [index, item] of files.entries()) {
        setSaving({ current: savedCount + index + 1, total });
        const named =
          total > 1
            ? new File([item.file], `${savedCount + index + 1}-${item.file.name}`, {
                type: item.file.type,
              })
            : item.file;
        const data = new FormData();
        data.append("file", named);
        data.set("profileId", profileId);
        data.set("lockProfile", "1");
        data.set("category", draft.category);
        data.set("title", title);
        data.set("documentDate", draft.date);
        data.set("body", primaryId.current ? "" : body);
        data.set("payload", primaryId.current ? "{}" : JSON.stringify(payload));
        if (primaryId.current) {
          data.set("recordId", primaryId.current);
        }
        if (index === files.length - 1) {
          data.set("finalize", "1");
        }
        const result = await saveDetectedDocument(data);
        if (result.error || !result.documentId) {
          throw new SaveError(result.error ?? `„${item.file.name}” nu a putut fi salvat.`);
        }
        primaryId.current = primaryId.current ?? result.documentId;
        done += 1;
      }
      onSaved?.();
    } catch (saveError) {
      // Files already stored leave the list so a retry cannot duplicate them.
      setFiles(files.slice(done));
      setSavedCount(savedCount + done);
      const message =
        saveError instanceof SaveError ? saveError.message : "Înregistrarea nu a putut fi salvată.";
      setError(
        primaryId.current
          ? `${message} Apasă Salvează restul pentru fișierele rămase.`
          : message,
      );
    } finally {
      setSaving(null);
    }
  }

  useEffect(() => {
    saveRef.current = () => {
      void onSave();
    };
  });

  const savingLabel = saving
    ? saving.total > 1
      ? `Se salvează ${saving.current}/${saving.total}…`
      : "Se salvează…"
    : null;

  useEffect(() => {
    if (!onSaveActionChange) {
      return;
    }
    if (mode === "pick" || reading) {
      onSaveActionChange(null);
      return;
    }
    onSaveActionChange({
      label: savingLabel ?? (savedCount > 0 ? "Salvează restul" : "Salvează"),
      disabled: Boolean(savingLabel) || preparing || (mode === "files" && !driveConnected),
      loading: Boolean(savingLabel),
      onSave: () => saveRef.current(),
    });
  }, [mode, reading, savingLabel, savedCount, preparing, driveConnected, onSaveActionChange]);

  useEffect(() => () => onSaveActionChange?.(null), [onSaveActionChange]);

  const inputs = (
    <>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = "";
          void takeFiles(chosen);
        }}
      />
      <input
        ref={fileRef}
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = "";
          void takeFiles(chosen);
        }}
      />
    </>
  );

  const errorBox = error ? (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {error}
    </p>
  ) : null;

  if (mode === "pick") {
    return (
      <div className="flex flex-col gap-3">
        {inputs}
        <p className="text-sm text-muted-foreground">
          Pentru <span className="font-medium text-foreground">{profileName}</span>
        </p>
        {errorBox}
        {driveConnected ? null : <DriveConnectCta canConnect={canConnectDrive} />}
        <Choice
          icon={<Camera aria-hidden />}
          title="Fă o poză"
          hint="Fotografiază documentul, iar textul se citește automat (OCR)"
          disabled={!driveConnected || preparing}
          onClick={() => cameraRef.current?.click()}
        />
        <Choice
          icon={<FolderOpen aria-hidden />}
          title={preparing ? "Se pregătesc fișierele…" : "Alege fișiere"}
          hint={`Imagini, PDF, Word sau text, până la ${MAX_RECORD_FILES} fișiere, cu citire OCR`}
          disabled={!driveConnected || preparing}
          onClick={() => fileRef.current?.click()}
        />
        <Choice
          icon={<NotebookPen aria-hidden />}
          title="Doar notă"
          hint="Scrie ce a spus medicul, fără fișier"
          disabled={preparing}
          onClick={() => {
            setError(null);
            setMode("note");
          }}
        />
      </div>
    );
  }

  const locked = savedCount > 0 || Boolean(saving);
  const field = (name: Field, label: string, control: ReactNode, required = false) => (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-5 items-center justify-between gap-2">
        <Label htmlFor={`${uid}-${name}`} required={required}>
          {label}
        </Label>
        {suggested.has(name) ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            <Sparkles className="size-3" aria-hidden />
            Propus
          </span>
        ) : null}
      </div>
      {control}
    </div>
  );
  const suggestClass = (name: Field) => (suggested.has(name) ? "border-primary/60 bg-primary/5" : "");
  const textField = (
    name: "doctorName" | "clinicName" | "specialty",
    label: string,
    options: string[],
    placeholder: string,
  ) =>
    field(
      name,
      label,
      <>
        <Input
          id={`${uid}-${name}`}
          list={`${uid}-${name}-list`}
          maxLength={200}
          autoComplete="off"
          placeholder={placeholder}
          className={suggestClass(name)}
          value={draft[name]}
          onChange={(event) => edit(name, event.target.value)}
        />
        <datalist id={`${uid}-${name}-list`}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      </>,
    );

  const bodyField = field(
    "body",
    mode === "note" ? "Notă" : "Text citit din document (OCR)",
    <Textarea
      id={`${uid}-body`}
      maxLength={mode === "note" ? 4000 : MAX_EXTRACTED_TEXT}
      className={mode === "note" ? "min-h-28" : "min-h-48"}
      placeholder={mode === "note" ? "Ce s-a discutat, diagnosticul notat…" : "Scrie aici conținutul documentului"}
      value={draft.body}
      onChange={(event) => edit("body", event.target.value)}
    />,
  );

  return (
    <div className="flex flex-col gap-4">
      {inputs}
      {errorBox}
      {mode === "files" ? (
        <div className="flex flex-col gap-2">
          <ul className="flex gap-2 overflow-x-auto pt-2 pr-2 pb-1">
            {files.map((item) => (
              <li key={item.key} className="relative shrink-0">
                <div className="flex size-20 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                  {item.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.preview} alt={item.file.name} className="size-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 px-1 text-center text-[10px] leading-tight text-muted-foreground">
                      <FileText className="size-6" aria-hidden />
                      <span className="line-clamp-2 break-all">{item.file.name}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Elimină ${item.file.name}`}
                  disabled={Boolean(saving)}
                  className="absolute -top-3 -right-3 flex size-11 items-center justify-center"
                  onClick={() => removeFile(item.key)}
                >
                  <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-background shadow">
                    <X className="size-3.5" aria-hidden />
                  </span>
                </button>
              </li>
            ))}
            <li className="flex shrink-0 gap-2 pl-1">
              <button
                type="button"
                aria-label="Mai fă o poză"
                disabled={preparing || Boolean(saving)}
                className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground hover:bg-muted"
                onClick={() => cameraRef.current?.click()}
              >
                <Camera className="size-5" aria-hidden />
                Poză
              </button>
              <button
                type="button"
                aria-label="Adaugă fișiere"
                disabled={preparing || Boolean(saving)}
                className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground hover:bg-muted"
                onClick={() => fileRef.current?.click()}
              >
                <Plus className="size-5" aria-hidden />
                Fișier
              </button>
            </li>
          </ul>
          {savedCount > 0 ? (
            <p className="text-sm text-muted-foreground">
              {savedCount === 1 ? "1 fișier salvat." : `${savedCount} fișiere salvate.`}
            </p>
          ) : null}
          {reading ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center gap-3 rounded-xl border bg-muted/50 px-4 py-10 text-center"
            >
              <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
              <p className="font-medium">
                Se citește textul din document (OCR)
                {reading.total > 1 ? ` ${reading.current} din ${reading.total}` : ""}…
              </p>
              <p className="text-sm text-muted-foreground">
                Formularul apare imediat ce citirea se termină.
              </p>
            </div>
          ) : null}
          {!reading && readCount > 0 && unread.length === 0 && savedCount === 0 ? (
            <p role="status" className="flex items-center gap-2 text-sm text-primary">
              <ScanText className="size-4 shrink-0" aria-hidden />
              Textul a fost citit din document (OCR).
            </p>
          ) : null}
          {!reading && unread.length > 0 && savedCount === 0 ? (
            <div role="status" className="flex flex-col gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
              <p>
                {readCount === 0
                  ? "Nu am putut citi textul din document. Încearcă din nou sau completează manual."
                  : `Nu am putut citi: ${unread.join(", ")}.`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                disabled={Boolean(saving) || preparing}
                onClick={() => void read(files)}
              >
                <RotateCw aria-hidden />
                Citește din nou
              </Button>
            </div>
          ) : null}
          {notice ? (
            <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
              {notice}
            </p>
          ) : null}
          {!reading && suggested.size > 0 ? (
            <p className="text-sm text-muted-foreground">
              Câmpurile marcate „Propus” au fost completate automat. Verifică-le.
            </p>
          ) : null}
        </div>
      ) : (
        <Button
          type="button"
          variant="ghost"
          className="w-fit px-2"
          disabled={Boolean(saving)}
          onClick={() => setMode("pick")}
        >
          ← Alege alt mod
        </Button>
      )}

      <fieldset disabled={locked} hidden={Boolean(reading)} className={reading ? "hidden" : "flex min-w-0 flex-col gap-4"}>
        {field(
          "title",
          "Titlu",
          <Input
            id={`${uid}-title`}
            required
            maxLength={160}
            placeholder="ex. Control pediatrie"
            value={draft.title}
            onChange={(event) => edit("title", event.target.value)}
          />,
          true,
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {field(
            "category",
            "Tip",
            <Select
              id={`${uid}-category`}
              className={suggestClass("category")}
              value={draft.category}
              onChange={(event) => {
                edit("category", event.target.value as RecordCategory);
                setLabs([]);
              }}
            >
              {RECORD_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </Select>,
          )}
          {field(
            "date",
            "Data",
            <Input
              id={`${uid}-date`}
              type="date"
              required
              className={suggestClass("date")}
              value={draft.date}
              onChange={(event) => edit("date", event.target.value)}
            />,
            true,
          )}
        </div>
        {bodyField}
        {textField("doctorName", "Medic", known.doctors, "ex. Dr. Popescu")}
        {textField("clinicName", "Clinică", known.clinics, "ex. Clinica Sănătatea")}
        {textField("specialty", "Specialitate", known.specialties, "ex. Pediatrie")}

        {draft.category === "Analiză" ? (
          <LabRowsEditor
            key={labProposals.length > 0 ? `p-${labProposals.length}-${labProposals[0].testName}` : "manual"}
            proposals={labProposals}
            onChange={setLabs}
          />
        ) : null}

        {draft.category === "Analiză" && mode === "note"
          ? null
          : field(
              "recommendations",
              "Recomandările medicului",
              <Textarea
                id={`${uid}-recommendations`}
                maxLength={4000}
                className="min-h-20"
                placeholder="Doar ce a spus medicul, fără interpretări."
                value={draft.recommendations}
                onChange={(event) => edit("recommendations", event.target.value)}
              />,
            )}
      </fieldset>
    </div>
  );
}

class SaveError extends Error {}

function Choice({
  icon,
  title,
  hint,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-16 items-center gap-3 rounded-xl border bg-background px-3 py-2.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
