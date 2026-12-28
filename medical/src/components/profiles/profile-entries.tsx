"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  HomeUpload,
  type CapturePrefill,
  type CaptureSaveAction,
} from "@/components/profiles/home-upload";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";

export function CaptureDialog({
  open,
  onClose,
  profileId,
  profileName,
  driveConnected,
  canConnectDrive = false,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  profileName: string;
  driveConnected: boolean;
  canConnectDrive?: boolean;
  prefill?: CapturePrefill;
}) {
  const router = useRouter();
  const [saveAction, setSaveAction] = useState<CaptureSaveAction | null>(null);
  const saving = Boolean(saveAction?.loading);

  return (
    <FormDialog
      open={open}
      title="Înregistrare nouă"
      pending={saving}
      onClose={onClose}
      footer={
        saveAction ? (
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Renunță
            </Button>
            <Button
              type="button"
              loading={saveAction.loading}
              disabled={saveAction.disabled}
              onClick={saveAction.onSave}
            >
              {saveAction.label}
            </Button>
          </>
        ) : undefined
      }
    >
      {open ? (
        <HomeUpload
          profileId={profileId}
          profileName={profileName}
          driveConnected={driveConnected}
          canConnectDrive={canConnectDrive}
          prefill={prefill}
          onSaveActionChange={setSaveAction}
          onSaved={() => {
            onClose();
            router.refresh();
          }}
        />
      ) : null}
    </FormDialog>
  );
}

export function ProfileEntries({
  profileId,
  profileName,
  driveConnected,
  canConnectDrive = false,
}: {
  profileId: string;
  profileName: string;
  driveConnected: boolean;
  canConnectDrive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Înregistrare nouă
      </Button>
      <CaptureDialog
        open={open}
        onClose={() => setOpen(false)}
        profileId={profileId}
        profileName={profileName}
        driveConnected={driveConnected}
        canConnectDrive={canConnectDrive}
      />
    </>
  );
}
