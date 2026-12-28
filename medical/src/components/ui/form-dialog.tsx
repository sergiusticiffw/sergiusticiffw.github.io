"use client";

import { ArrowLeft, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

export function FormDialog({
  open,
  title,
  pending = false,
  onClose,
  back = false,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  pending?: boolean;
  onClose: () => void;
  /** Shows a back arrow instead of the close icon for nested steps. */
  back?: boolean;
  /** Sticky bottom actions (Renunță / Salvează). */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function close() {
    if (!pending) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-0 h-dvh max-h-dvh w-full max-w-none rounded-none border-0 bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-[2px] open:animate-in open:fade-in-0 sm:m-auto sm:h-auto sm:max-h-[min(92dvh,44rem)] sm:w-[min(100%-2rem,32rem)] sm:rounded-xl sm:border sm:open:zoom-in-95"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          close();
        }
      }}
    >
      <div className="flex h-full max-h-dvh flex-col sm:max-h-[min(92dvh,44rem)]">
        <div className="flex items-center gap-2 border-b px-3 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
          {back ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Înapoi"
              disabled={pending}
              onClick={close}
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Button>
          ) : null}
          <h2
            id={titleId}
            className={`min-w-0 flex-1 truncate text-base font-semibold ${back ? "" : "pl-1"}`}
          >
            {title}
          </h2>
          {back ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Închide"
              disabled={pending}
              onClick={close}
            >
              <X className="size-5" aria-hidden />
            </Button>
          )}
        </div>
        <div
          className={
            footer
              ? "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3"
              : "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          }
        >
          {children}
        </div>
        {footer ? (
          <div className="flex gap-2 border-t px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] *:min-w-0 *:flex-1 sm:justify-end sm:*:flex-none">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
