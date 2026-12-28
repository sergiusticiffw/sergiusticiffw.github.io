"use client";

import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import {
  addRecordFile,
  deleteRecordFile,
  replaceRecordFile,
  updateRecord,
  type RecordKind,
} from "@/app/(app)/profiles/document-actions";
import { loadKnownValues } from "@/app/(app)/profiles/record-actions";
import type { PreviewFile } from "@/components/profiles/document-preview";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { prepareUploads } from "@/lib/client-image";
import type { KnownValues } from "@/lib/document-parser";
import { ACCEPTED_FILE_TYPES, MAX_RECORD_FILES } from "@/lib/files";
import {
  DEFAULT_RECORD_CATEGORY,
  parseRecordCategory,
  RECORD_CATEGORIES,
  type RecordCategory,
} from "@/lib/record-category";
import { requireSensitiveUnlock } from "@/lib/sensitive-action";

export function EditRecordButton({
  kind,
  id,
  title,
  date,
  body,
  category = DEFAULT_RECORD_CATEGORY,
  doctorName = "",
  clinicName = "",
  specialty = "",
  files = [],
  children,
}: {
  kind: RecordKind;
  id: string;
  title: string;
  date: string;
  body: string;
  category?: string | null;
  doctorName?: string;
  clinicName?: string;
  specialty?: string;
  files?: PreviewFile[];
  children?: ReactNode;
}) {
  const router = useRouter();
  const replaceRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<
    "save" | "replace" | "delete" | "add" | null
  >(null);
  const [confirmFileId, setConfirmFileId] = useState<string | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftDate, setDraftDate] = useState(date);
  const [draftBody, setDraftBody] = useState(body);
  const [draftDoctorName, setDraftDoctorName] = useState(doctorName);
  const [draftClinicName, setDraftClinicName] = useState(clinicName);
  const [draftSpecialty, setDraftSpecialty] = useState(specialty);
  const initialCategory = () =>
    parseRecordCategory(category || (kind === "lab" ? "Analiză" : DEFAULT_RECORD_CATEGORY));
  const [draftCategory, setDraftCategory] = useState<RecordCategory>(initialCategory);
  const [known, setKnown] = useState<KnownValues | null>(null);

  function closeForm() {
    if (pending) {
      return;
    }
    setOpen(false);
  }

  function openForm() {
    setDraftTitle(title);
    setDraftDate(date);
    setDraftBody(body);
    setDraftDoctorName(doctorName);
    setDraftClinicName(clinicName);
    setDraftSpecialty(specialty);
    setDraftCategory(initialCategory());
    setError(null);
    setConfirmFileId(null);
    setReplacingId(null);
    setOpen(true);
    if (!known) {
      void loadKnownValues().then(setKnown).catch(() => undefined);
    }
  }

  async function onSave() {
    setPending("save");
    setError(null);
    try {
      const result = await updateRecord(kind, id, {
        title: draftTitle,
        date: draftDate,
        body: draftBody,
        category: draftCategory,
        doctorName: draftDoctorName,
        clinicName: draftClinicName,
        specialty: draftSpecialty,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Înregistrarea nu a putut fi salvată. Încearcă din nou.");
    } finally {
      setPending(null);
    }
  }

  async function onReplace(fileList: FileList | null) {
    const chosen = fileList?.[0];
    const documentId = replaceId.current;
    replaceId.current = null;
    if (replaceRef.current) {
      replaceRef.current.value = "";
    }
    if (!chosen || !documentId || pending) {
      return;
    }
    setError(null);
    setReplacingId(documentId);
    setPending("replace");
    try {
      const prepared = await prepareUploads([chosen]);
      if (prepared.error || !prepared.files[0]) {
        setError(prepared.error ?? "Fișierul nu a putut fi pregătit.");
        return;
      }
      const data = new FormData();
      data.set("documentId", documentId);
      data.append("file", prepared.files[0]);
      const result = await replaceRecordFile(data);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Fișierul nu a putut fi înlocuit. Încearcă din nou.");
    } finally {
      setPending(null);
      setReplacingId(null);
    }
  }

  async function onAdd(chosenFiles: File[]) {
    const chosen = chosenFiles.filter((file) => file.size > 0);
    if (chosen.length === 0 || pending) {
      return;
    }
    const remaining = MAX_RECORD_FILES - files.length;
    if (remaining <= 0) {
      setError(`Poți avea cel mult ${MAX_RECORD_FILES} fișiere la o înregistrare.`);
      return;
    }
    if (chosen.length > remaining) {
      setError(
        remaining === 1
          ? "Mai poți adăuga un singur fișier."
          : `Mai poți adăuga ${remaining} fișiere.`,
      );
      return;
    }
    setError(null);
    setPending("add");
    try {
      const prepared = await prepareUploads(chosen);
      if (prepared.error) {
        setError(prepared.error);
        return;
      }
      let currentKind = kind;
      let currentId = id;
      for (const [index, file] of prepared.files.entries()) {
        const data = new FormData();
        data.append("file", file);
        const result = await addRecordFile(currentKind, currentId, data);
        if (result.error) {
          setError(
            prepared.files.length > 1
              ? `Fișierul ${index + 1} din ${prepared.files.length} nu a putut fi adăugat. ${result.error}`
              : result.error,
          );
          return;
        }
        if (result.recordId) {
          currentKind = "document";
          currentId = result.recordId;
        }
      }
      if (currentId !== id) {
        router.push(`/records/${currentId}`);
        return;
      }
      router.refresh();
    } catch {
      setError("Fișierul nu a putut fi adăugat. Încearcă din nou.");
    } finally {
      setPending(null);
    }
  }

  async function onDeleteFile(fileId: string) {
    if (pending) {
      return;
    }
    setError(null);
    setPending("delete");
    try {
      const unlock = await requireSensitiveUnlock();
      if (unlock.error) {
        setError(unlock.error);
        return;
      }
      const result = await deleteRecordFile(fileId);
      if (result.error) {
        setError(result.error);
        return;
      }
      setConfirmFileId(null);
      if (files.length <= 1) {
        setOpen(false);
      }
      router.refresh();
    } catch {
      setError("Fișierul nu a putut fi șters. Încearcă din nou.");
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="shrink-0"
        disabled={pending !== null}
        onClick={openForm}
      >
        <Pencil aria-hidden />
        Modifică
      </Button>
      {children}
      <FormDialog
        open={open}
        title="Modifică înregistrarea"
        pending={pending !== null}
        onClose={closeForm}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending !== null}
              onClick={closeForm}
            >
              Renunță
            </Button>
            <Button
              type="submit"
              form={`edit-record-${id}`}
              loading={pending === "save"}
              disabled={pending !== null}
            >
              {pending === "save" ? "Se salvează…" : "Salvează"}
            </Button>
          </>
        }
      >
        <form
          id={`edit-record-${id}`}
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) {
              void onSave();
            }
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor={`record-category-${id}`}>Tip</Label>
            <Select
              id={`record-category-${id}`}
              className="h-11"
              value={draftCategory}
              onChange={(event) =>
                setDraftCategory(event.target.value as RecordCategory)
              }
            >
              {RECORD_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
              <Label htmlFor={`record-title-${id}`} required>
                {kind === "lab" ? "Nume" : "Titlu"}
              </Label>
              <Input
                id={`record-title-${id}`}
                value={draftTitle}
                maxLength={160}
                required
                className="h-11"
                onChange={(event) => setDraftTitle(event.target.value)}
              />
            </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`record-date-${id}`} required>Data</Label>
            <Input
              id={`record-date-${id}`}
              type="date"
              required
              value={draftDate}
              className="h-11"
              onChange={(event) => setDraftDate(event.target.value)}
            />
          </div>
          {kind === "lab" ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`record-clinic-${id}`}>Laborator</Label>
              <Input
                id={`record-clinic-${id}`}
                  list={`record-clinic-list-${id}`}
                value={draftClinicName}
                maxLength={200}
                autoComplete="off"
                className="h-11"
                onChange={(event) => setDraftClinicName(event.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`record-doctor-${id}`}>Medic</Label>
                <Input
                  id={`record-doctor-${id}`}
                  list={`record-doctor-list-${id}`}
                  value={draftDoctorName}
                  maxLength={200}
                  autoComplete="off"
                  className="h-11"
                  placeholder="ex. Dr. Popescu"
                  onChange={(event) => setDraftDoctorName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`record-clinic-${id}`}>Clinică</Label>
                <Input
                  id={`record-clinic-${id}`}
                  list={`record-clinic-list-${id}`}
                  value={draftClinicName}
                  maxLength={200}
                  autoComplete="off"
                  className="h-11"
                  onChange={(event) => setDraftClinicName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`record-specialty-${id}`}>Specialitate</Label>
                <Input
                  id={`record-specialty-${id}`}
                  list={`record-specialty-list-${id}`}
                  value={draftSpecialty}
                  maxLength={200}
                  autoComplete="off"
                  className="h-11"
                  placeholder="ex. Pediatrie"
                  onChange={(event) => setDraftSpecialty(event.target.value)}
                />
              </div>
            </>
          )}
          {(
            [
              ["doctor", known?.doctors],
              ["clinic", known?.clinics],
              ["specialty", known?.specialties],
            ] as const
          ).map(([name, values]) => (
            <datalist key={name} id={`record-${name}-list-${id}`}>
              {(values ?? []).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ))}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`record-body-${id}`}>
              {kind === "consultation" ? "Notă" : "Text"}
            </Label>
            <Textarea
              id={`record-body-${id}`}
              value={draftBody}
              className="max-h-48 min-h-24"
              onChange={(event) => setDraftBody(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Fișiere</p>
            <input
              ref={replaceRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              className="sr-only"
              aria-label="Înlocuiește fișierul"
              disabled={pending !== null}
              onChange={(event) => {
                void onReplace(event.target.files);
              }}
            />
            <input
              ref={addRef}
              id={`record-add-${id}`}
              type="file"
              multiple
              accept={ACCEPTED_FILE_TYPES}
              className="sr-only"
              aria-label="Adaugă fișiere"
              disabled={pending !== null || files.length >= MAX_RECORD_FILES}
              onChange={(event) => {
                const chosenFiles = [...(event.target.files ?? [])];
                event.target.value = "";
                void onAdd(chosenFiles);
              }}
            />
            {files.length >= MAX_RECORD_FILES ? (
              <p className="text-sm text-muted-foreground">
                Ai atins limita de {MAX_RECORD_FILES} fișiere.
              </p>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border border-dashed px-3 py-3">
                <p className="text-sm">Adaugă un fișier nou</p>
                <p className="text-xs text-muted-foreground">
                  Imagini, PDF, Word (.docx) sau text (.txt).
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={pending !== null}
                  onClick={() => addRef.current?.click()}
                >
                  {pending === "add" ? "Se adaugă…" : "Alege fișiere"}
                </Button>
              </div>
            )}
            {files.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {files.map((file) => (
                  <li key={file.id} className="rounded-lg border px-3 py-2">
                    <p className="truncate text-sm">{file.filename}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        disabled={pending !== null}
                        onClick={() => {
                          replaceId.current = file.id;
                          replaceRef.current?.click();
                        }}
                      >
                        {pending === "replace" && replacingId === file.id
                          ? "Se înlocuiește…"
                          : "Înlocuiește"}
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        className="h-11"
                        disabled={pending !== null}
                        onClick={() => {
                          setError(null);
                          setConfirmFileId(file.id);
                        }}
                      >
                        Șterge
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Nu sunt fișiere atașate.
              </p>
            )}
          </div>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
        </form>
      </FormDialog>
      <ConfirmDialog
        open={confirmFileId !== null}
        title={
          files.length > 1 ? "Ștergi fișierul?" : "Ștergi înregistrarea?"
        }
        description={
          files.length > 1
            ? "Se șterge doar acest fișier din Google Drive. Restul rămân."
            : "Este ultimul fișier. Se șterge toată înregistrarea."
        }
        confirmLabel={
          files.length > 1 ? "Șterge fișierul" : "Șterge înregistrarea"
        }
        pending={pending === "delete"}
        error={error}
        onConfirm={() => {
          if (confirmFileId) {
            void onDeleteFile(confirmFileId);
          }
        }}
        onCancel={() => {
          if (pending !== "delete") {
            setConfirmFileId(null);
          }
        }}
      />
    </>
  );
}
