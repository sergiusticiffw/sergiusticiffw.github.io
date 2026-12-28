"use client";

import { IdCard, Plus, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import {
  DocumentGallery,
  type PreviewFile,
  type PreviewTile,
} from "@/components/profiles/document-preview";
import type { ProfileIdentityDoc } from "@/components/profiles/profile-identity-docs";
import type { ProfileInsurance } from "@/components/profiles/profile-insurance";
import { formatShortDate } from "@/lib/format";

/** One-tap access to the current insurance policy and identity documents. */
export function QuickDocs({
  insurances,
  identityDocs,
  today,
  canEdit,
  onManage,
}: {
  insurances: ProfileInsurance[];
  identityDocs: ProfileIdentityDoc[];
  today: string;
  canEdit: boolean;
  onManage: () => void;
}) {
  const active = insurances.filter((item) => item.start_date <= today && today <= item.end_date);
  const policies = active.length > 0 ? active : insurances.slice(0, 1);
  const files: PreviewFile[] = [];
  const tiles = new Map<string, PreviewTile>();
  const extra: ReactNode[] = [];

  function add(
    key: string,
    doc: { source_document_id: string | null; filename: string | null; mime_type: string | null },
    tile: PreviewTile,
  ) {
    if (doc.source_document_id && !tiles.has(doc.source_document_id)) {
      files.push({
        id: doc.source_document_id,
        filename: doc.filename || tile.title,
        mimeType: doc.mime_type,
      });
      tiles.set(doc.source_document_id, tile);
      return;
    }
    extra.push(<ManageTile key={key} tile={tile} onClick={onManage} />);
  }

  for (const item of policies) {
    const expired = item.end_date < today;
    const future = item.start_date > today;
    add(item.id, item, {
      icon: <ShieldCheck aria-hidden />,
      label: "Poliță",
      title: item.title,
      detail: (
        <span
          className={
            expired ? "font-medium text-destructive" : "text-emerald-700 dark:text-emerald-300"
          }
        >
          {expired
            ? `Expirată ${formatShortDate(item.end_date)}`
            : future
              ? `Din ${formatShortDate(item.start_date)}`
              : `Până la ${formatShortDate(item.end_date)}`}
        </span>
      ),
    });
  }
  if (policies.length === 0 && canEdit) {
    extra.push(
      <ManageTile
        key="add-policy"
        dashed
        tile={{ icon: <Plus aria-hidden />, label: "Poliță", title: "Adaugă polița" }}
        onClick={onManage}
      />,
    );
  }

  for (const doc of identityDocs) {
    add(doc.id, doc, {
      icon: <IdCard aria-hidden />,
      label: "Act de identitate",
      title: doc.title,
      detail: <span className="text-primary">Deschide</span>,
    });
  }
  if (identityDocs.length === 0 && canEdit) {
    extra.push(
      <ManageTile
        key="add-identity"
        dashed
        tile={{ icon: <Plus aria-hidden />, label: "Act de identitate", title: "Adaugă actul" }}
        onClick={onManage}
      />,
    );
  }

  if (files.length === 0 && extra.length === 0) {
    return null;
  }

  return (
    <section aria-label="Poliță și acte de identitate">
      {files.length > 0 ? (
        <DocumentGallery
          files={files}
          layout="tiles"
          renderTile={(file) => tiles.get(file.id) ?? { icon: null, label: "Document", title: file.filename }}
          trailing={extra}
        />
      ) : (
        <ul className="grid grid-cols-2 gap-2">{extra}</ul>
      )}
    </section>
  );
}

function ManageTile({
  tile,
  dashed = false,
  onClick,
}: {
  tile: PreviewTile;
  dashed?: boolean;
  onClick: () => void;
}) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onClick}
        className={`flex h-full min-h-24 w-full min-w-0 flex-col justify-between gap-1 rounded-xl border p-3 text-left hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none ${
          dashed ? "border-dashed" : "bg-card"
        }`}
      >
        <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-4">
            {tile.icon}
          </span>
          <span className="min-w-0 truncate">{tile.label}</span>
        </span>
        <span className="block truncate text-sm font-semibold">{tile.title}</span>
        {tile.detail ? <span className="block truncate text-xs">{tile.detail}</span> : null}
      </button>
    </li>
  );
}
