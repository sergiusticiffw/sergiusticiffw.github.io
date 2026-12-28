"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  createIdentityDoc,
  deleteIdentityDoc,
  updateIdentityDoc,
} from "@/app/(app)/profiles/identity-actions";
import { DriveConnectCta } from "@/components/layout/drive-connect-cta";
import { DocumentGallery } from "@/components/profiles/document-preview";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { prepareUploads } from "@/lib/client-image";
import { ACCEPTED_FILE_TYPES } from "@/lib/files";
import { formatShortDate } from "@/lib/format";
import { requireSensitiveUnlock } from "@/lib/sensitive-action";

export type ProfileIdentityDoc = {
  id: string;
  title: string;
  issued_date: string | null;
  notes: string | null;
  source_document_id: string | null;
  filename: string | null;
  mime_type: string | null;
};

const TITLE_SUGGESTIONS = [
  "Buletin de identitate",
  "Certificat de naștere",
  "Pașaport",
  "Permis de conducere",
];

export type IdentityDraft = {
  title: string;
  issuedDate: string;
  notes: string;
  file: File | null;
};

export function emptyIdentityDraft(
  doc?: ProfileIdentityDoc | null,
): IdentityDraft {
  return {
    title: doc?.title ?? "",
    issuedDate: doc?.issued_date ?? "",
    notes: doc?.notes ?? "",
    file: null,
  };
}

/** Fields only — saved with the parent profile form. */
export function ProfileIdentityFields({
  idPrefix,
  doc,
  draft,
  onChange,
  driveConnected,
  onDeleted,
  standalone = false,
}: {
  standalone?: boolean;
  idPrefix: string;
  doc?: ProfileIdentityDoc | null;
  draft: IdentityDraft;
  onChange: (next: IdentityDraft) => void;
  driveConnected: boolean;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onConfirmDelete() {
    if (!doc) {
      onChange(emptyIdentityDraft(null));
      setDeleting(false);
      return;
    }
    setPendingDelete(true);
    setDeleteError(null);
    const unlock = await requireSensitiveUnlock();
    if (unlock.error) {
      setDeleteError(unlock.error);
      setPendingDelete(false);
      return;
    }
    const result = await deleteIdentityDoc(doc.id);
    setPendingDelete(false);
    if (result.error) {
      setDeleteError(result.error);
      return;
    }
    onChange(emptyIdentityDraft(null));
    onDeleted?.();
    setDeleting(false);
    router.refresh();
  }

  return (
    <div className={standalone ? "flex flex-col gap-3" : "flex flex-col gap-3 border-t pt-4"}>
      {standalone ? null : (
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">Act de identitate</h3>
          <p className="text-xs text-muted-foreground">
            Buletin, certificat de naștere sau alt document pe persoană.
          </p>
        </div>
        {doc ? (
          <Button
            type="button"
            variant="ghost"
            className="shrink-0 px-2 text-destructive"
            onClick={() => {
              setDeleteError(null);
              setDeleting(true);
            }}
          >
            Șterge
          </Button>
        ) : null}
      </div>
      )}

      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-identity-title`} required={standalone}>Titlu</Label>
        <Input
          id={`${idPrefix}-identity-title`}
          maxLength={160}
          className="h-11"
          value={draft.title}
          list={`${idPrefix}-identity-title-suggestions`}
          placeholder="ex. Buletin de identitate"
          onChange={(event) =>
            onChange({ ...draft, title: event.target.value })
          }
        />
        <datalist id={`${idPrefix}-identity-title-suggestions`}>
          {TITLE_SUGGESTIONS.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-identity-issued`}>Data (opțional)</Label>
        <Input
          id={`${idPrefix}-identity-issued`}
          type="date"
          className="h-11"
          value={draft.issuedDate}
          onChange={(event) =>
            onChange({ ...draft, issuedDate: event.target.value })
          }
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-identity-notes`}>Notă (opțional)</Label>
        <Textarea
          id={`${idPrefix}-identity-notes`}
          className="min-h-20"
          value={draft.notes}
          maxLength={2000}
          onChange={(event) =>
            onChange({ ...draft, notes: event.target.value })
          }
        />
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-dashed px-3 py-3">
        <p className="text-sm">
          {doc ? "Înlocuiește fișierul (opțional)" : "Fișier"}
        </p>
        <p className="text-xs text-muted-foreground">
          PDF, imagine, Word sau text.
          {doc?.filename ? ` Actual: ${doc.filename}` : ""}
        </p>
        <input
          ref={fileRef}
          id={`${idPrefix}-identity-file`}
          type="file"
          accept={ACCEPTED_FILE_TYPES}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            onChange({ ...draft, file });
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={!driveConnected}
          onClick={() => fileRef.current?.click()}
        >
          Alege fișier
        </Button>
        {draft.file ? (
          <p className="text-xs text-muted-foreground">{draft.file.name}</p>
        ) : null}
        {!driveConnected ? <DriveConnectCta /> : null}
      </div>

      <ConfirmDialog
        open={deleting}
        title={doc ? `Ștergi actul „${doc.title}”?` : "Ștergi actul?"}
        description="Se șterge și fișierul din Google Drive. Acțiunea nu poate fi anulată."
        confirmLabel="Șterge"
        pending={pendingDelete}
        error={deleteError}
        onConfirm={() => {
          void onConfirmDelete();
        }}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}

export async function saveIdentityDraft(options: {
  profileId: string;
  existing: ProfileIdentityDoc | null | undefined;
  draft: IdentityDraft;
  driveConnected: boolean;
}): Promise<{ error?: string }> {
  const { profileId, existing, draft, driveConnected } = options;
  if (!existing && !draft.title.trim() && !draft.file) {
    return {};
  }

  const title = draft.title.trim();
  if (!title) {
    return { error: "Titlul actului este obligatoriu." };
  }
  if (!existing && !draft.file) {
    return { error: "Atașează fișierul actului de identitate." };
  }
  if ((draft.file || !existing) && !driveConnected) {
    return { error: "Conectează Google Drive ca să salvezi actul." };
  }

  const data = new FormData();
  data.set("profileId", profileId);
  if (existing) {
    data.set("identityId", existing.id);
  }
  data.set("title", title);
  data.set("issuedDate", draft.issuedDate);
  data.set("notes", draft.notes.trim());
  if (draft.file) {
    const prepared = await prepareUploads([draft.file]);
    if (prepared.error || !prepared.files[0]) {
      return { error: prepared.error ?? "Fișierul nu a putut fi pregătit." };
    }
    data.set("file", prepared.files[0]);
  }

  const result = existing
    ? await updateIdentityDoc(data)
    : await createIdentityDoc(data);
  if (result.error) {
    return { error: result.error };
  }
  return {};
}

export function ProfileIdentitySection({
  profileId,
  docs,
  driveConnected,
  canEdit,
}: {
  profileId: string;
  docs: ProfileIdentityDoc[];
  driveConnected: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ doc: ProfileIdentityDoc | null } | null>(null);
  const [draft, setDraft] = useState<IdentityDraft>(() => emptyIdentityDraft(null));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProfileIdentityDoc | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function open(doc: ProfileIdentityDoc | null) {
    setDraft(emptyIdentityDraft(doc));
    setError(null);
    setEditing({ doc });
  }

  async function save() {
    if (!editing || pending) return;
    if (!draft.title.trim()) {
      setError("Titlul actului este obligatoriu.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await saveIdentityDraft({
        profileId,
        existing: editing.doc,
        draft,
        driveConnected,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setEditing(null);
      router.refresh();
    } catch {
      setError("Actul nu a putut fi salvat. Încearcă din nou.");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!deleting || pending) return;
    setPending(true);
    setDeleteError(null);
    try {
      const unlock = await requireSensitiveUnlock();
      if (unlock.error) {
        setDeleteError(unlock.error);
        return;
      }
      const result = await deleteIdentityDoc(deleting.id);
      if (result.error) {
        setDeleteError(result.error);
        return;
      }
      setDeleting(null);
      router.refresh();
    } catch {
      setDeleteError("Actul nu a putut fi șters. Încearcă din nou.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Act de identitate</h2>
        {canEdit ? (
          <Button type="button" variant="outline" onClick={() => open(null)}>
            <Plus aria-hidden />
            Adaugă
          </Button>
        ) : null}
      </div>
      {docs.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
          Niciun act adăugat. Poți păstra aici buletinul, certificatul de naștere sau pașaportul.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {docs.map((doc) => (
            <li key={doc.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
              <div>
                <p className="text-base font-medium">{doc.title}</p>
                {doc.issued_date ? (
                  <p className="text-sm text-muted-foreground">
                    Emis la {formatShortDate(doc.issued_date)}
                  </p>
                ) : null}
                {doc.notes ? (
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">{doc.notes}</p>
                ) : null}
              </div>
              {doc.source_document_id ? (
                <DocumentGallery
                  layout="rows"
                  files={[
                    {
                      id: doc.source_document_id,
                      filename: doc.filename || doc.title,
                      mimeType: doc.mime_type,
                    },
                  ]}
                />
              ) : null}
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => open(doc)}>
                    Modifică
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleting(doc);
                    }}
                  >
                    Șterge
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <FormDialog
        open={editing !== null}
        title={editing?.doc ? "Modifică actul" : "Act nou"}
        pending={pending}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setEditing(null)}>
              Renunță
            </Button>
            <Button type="button" loading={pending} onClick={() => void save()}>
              {pending ? "Se salvează…" : "Salvează"}
            </Button>
          </>
        }
      >
        {editing ? (
          <>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <ProfileIdentityFields
              key={editing.doc?.id ?? "new"}
              standalone
              idPrefix={`docs-${profileId}`}
              doc={editing.doc}
              draft={draft}
              onChange={setDraft}
              driveConnected={driveConnected}
            />
          </>
        ) : null}
      </FormDialog>
      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? `Ștergi actul „${deleting.title}”?` : "Ștergi actul?"}
        description="Se șterge și fișierul din Google Drive. Acțiunea nu poate fi anulată."
        pending={pending}
        error={deleteError}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}
