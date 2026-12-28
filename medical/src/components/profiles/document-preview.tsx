"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type PreviewFile = {
  id: string;
  filename: string;
  mimeType: string | null;
};

function previewKind(filename: string, mimeType: string | null) {
  const lower = filename.toLowerCase();
  if (mimeType?.startsWith("image/")) {
    return "image";
  }
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    return "pdf";
  }
  if (mimeType === "text/plain" || lower.endsWith(".txt")) {
    return "text";
  }
  if (mimeType?.includes("wordprocessingml") || lower.endsWith(".docx")) {
    return "word";
  }
  return "file";
}

const kindLabel: Record<string, string> = {
  pdf: "PDF",
  text: "Text",
  word: "Word",
  file: "Fișier",
};

function viewUrl(id: string) {
  return `/api/documents/${id}`;
}

/** Mobile browsers cannot render PDFs inside iframes (broken-file icon). */
function useNativePdfViewer() {
  const [native, setNative] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(pointer: coarse), (max-width: 640px)");
    const sync = () => setNative(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return native;
}

function PdfGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className={className}
      aria-hidden
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M8 13h8M8 17h5" />
    </svg>
  );
}

function FileThumb({
  file,
  compact,
  nativePdf,
  onOpen,
}: {
  file: PreviewFile;
  compact: boolean;
  nativePdf: boolean;
  onOpen: () => void;
}) {
  const kind = previewKind(file.filename, file.mimeType);
  const url = viewUrl(file.id);
  return (
    <div className={compact ? "w-11" : "flex w-24 flex-col gap-1"}>
      <div
        className={
          compact
            ? "relative h-11 w-11 overflow-hidden rounded border bg-muted/40"
            : "relative h-24 w-24 overflow-hidden rounded-md border bg-muted/40"
        }
      >
        {kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
            <PdfGlyph className={compact ? "size-5" : "size-8"} />
            {compact ? null : (
              <span className="text-xs">{kindLabel[kind] ?? "Fișier"}</span>
            )}
          </span>
        )}
        {kind === "pdf" && nativePdf ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute inset-0 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`Deschide ${file.filename}`}
          />
        ) : (
          <button
            type="button"
            className="absolute inset-0 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`Vezi ${file.filename}`}
            onClick={onOpen}
          />
        )}
      </div>
      {compact ? null : (
        <span className="truncate text-xs text-muted-foreground">{file.filename}</span>
      )}
    </div>
  );
}

function PdfNativeView({
  filename,
  url,
  onOpenNative,
}: {
  filename: string;
  url: string;
  onOpenNative?: () => void;
}) {
  return (
    <div className="flex max-w-sm flex-col items-center gap-4 rounded-md bg-white/10 px-6 py-8 text-center">
      <PdfGlyph className="size-12 text-white/80" />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-white">{filename}</p>
        <p className="text-sm text-white/70">
          Pe telefon, PDF-ul se deschide în vizualizatorul nativ.
        </p>
      </div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center rounded-full bg-white px-5 text-sm font-medium text-neutral-950"
        onClick={() => onOpenNative?.()}
      >
        Deschide PDF
      </a>
    </div>
  );
}

function FileView({
  file,
  preferNativePdf,
  onOpenNativePdf,
}: {
  file: PreviewFile;
  preferNativePdf: boolean;
  onOpenNativePdf?: () => void;
}) {
  const kind = previewKind(file.filename, file.mimeType);
  const url = viewUrl(file.id);
  if (kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={file.filename}
        className="max-h-full max-w-full object-contain"
      />
    );
  }
  if (kind === "word" || kind === "file") {
    return (
      <p className="max-w-sm rounded-md bg-white/10 p-4 text-center text-sm text-white/80">
        Acest tip de fișier nu se poate afișa aici. Folosește „Descarcă” ca să
        îl deschizi pe telefon sau pe calculator.
      </p>
    );
  }
  if (kind === "pdf" && preferNativePdf) {
    return (
      <PdfNativeView
        filename={file.filename}
        url={url}
        onOpenNative={onOpenNativePdf}
      />
    );
  }
  return (
    <iframe
      title={file.filename}
      src={url}
      className="h-full w-full rounded-md bg-white"
    />
  );
}

function FileRow({
  file,
  nativePdf,
  onOpen,
  action,
}: {
  file: PreviewFile;
  nativePdf: boolean;
  onOpen: () => void;
  action?: ReactNode;
}) {
  const kind = previewKind(file.filename, file.mimeType);
  const url = viewUrl(file.id);
  const content = (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
        {kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <PdfGlyph className="size-6" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{file.filename}</span>
        <span className="block text-xs text-primary">
          Deschide{kind === "image" ? " imaginea" : ` ${kindLabel[kind] ?? "fișierul"}`}
        </span>
      </span>
    </>
  );
  const className =
    "flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
  return (
    <div className="flex items-center gap-1 rounded-xl border bg-card p-1.5">
      {kind === "pdf" && nativePdf ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
          {content}
        </a>
      ) : (
        <button type="button" className={className} onClick={onOpen}>
          {content}
        </button>
      )}
      {action}
    </div>
  );
}

export type PreviewTile = {
  icon: ReactNode;
  label: string;
  title: string;
  detail?: ReactNode;
};

function FileTile({
  file,
  tile,
  nativePdf,
  onOpen,
}: {
  file: PreviewFile;
  tile: PreviewTile;
  nativePdf: boolean;
  onOpen: () => void;
}) {
  const kind = previewKind(file.filename, file.mimeType);
  const content = (
    <>
      <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-4">
          {tile.icon}
        </span>
        <span className="min-w-0 truncate">{tile.label}</span>
      </span>
      <span className="block truncate text-sm font-semibold">{tile.title}</span>
      {tile.detail ? <span className="block truncate text-xs">{tile.detail}</span> : null}
    </>
  );
  const className =
    "flex h-full min-h-24 w-full min-w-0 flex-col justify-between gap-1 rounded-xl border bg-card p-3 text-left hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
  const aria = `Deschide ${tile.label}: ${tile.title}`;
  return kind === "pdf" && nativePdf ? (
    <a href={viewUrl(file.id)} target="_blank" rel="noopener noreferrer" className={className} aria-label={aria}>
      {content}
    </a>
  ) : (
    <button type="button" className={className} aria-label={aria} onClick={onOpen}>
      {content}
    </button>
  );
}

export function DocumentGallery({
  files,
  compact = false,
  layout = "grid",
  renderAction,
  renderTile,
  trailing,
}: {
  files: PreviewFile[];
  compact?: boolean;
  layout?: "grid" | "rows" | "tiles";
  renderAction?: (file: PreviewFile) => ReactNode;
  renderTile?: (file: PreviewFile) => PreviewTile;
  trailing?: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const ignoreSwipe = useRef(false);
  const leftForNativePdf = useRef(false);
  const preferNativePdf = useNativePdfViewer();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const current = files[index];
  const many = files.length > 1;

  function show(next: number) {
    setIndex(next);
    leftForNativePdf.current = false;
    setOpen(true);
  }

  function close() {
    leftForNativePdf.current = false;
    setOpen(false);
  }

  const step = useCallback((delta: number) => {
    setIndex((currentIndex) => {
      const length = files.length;
      if (length === 0) {
        return 0;
      }
      return (currentIndex + delta + length) % length;
    });
  }, [files.length]);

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

  // After returning from the native PDF viewer, drop the leftover interstitial.
  useEffect(() => {
    function onReturn() {
      if (
        !leftForNativePdf.current ||
        document.visibilityState !== "visible"
      ) {
        return;
      }
      leftForNativePdf.current = false;
      setOpen(false);
    }
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, []);

  useEffect(() => {
    if (files.length === 0) {
      setOpen(false);
      return;
    }
    if (index > files.length - 1) {
      setIndex(files.length - 1);
    }
  }, [files.length, index]);

  useEffect(() => {
    if (!open || !many) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, many, step]);

  if (files.length === 0) {
    return null;
  }

  return (
    <>
      <ul
        className={
          layout === "tiles"
            ? "grid grid-cols-2 gap-2"
            : layout === "rows"
              ? "flex flex-col gap-2"
              : "flex flex-wrap gap-1"
        }
      >
        {files.map((file, fileIndex) => (
          <li key={file.id} className={layout === "tiles" ? "min-w-0" : undefined}>
            {layout === "tiles" && renderTile ? (
              <FileTile
                file={file}
                tile={renderTile(file)}
                nativePdf={preferNativePdf}
                onOpen={() => show(fileIndex)}
              />
            ) : layout === "rows" ? (
              <FileRow
                file={file}
                nativePdf={preferNativePdf}
                onOpen={() => show(fileIndex)}
                action={renderAction?.(file)}
              />
            ) : (
              <FileThumb
                file={file}
                compact={compact}
                nativePdf={preferNativePdf}
                onOpen={() => show(fileIndex)}
              />
            )}
          </li>
        ))}
        {trailing}
      </ul>
      <dialog
        ref={dialogRef}
        aria-label={current ? `Document: ${current.filename}` : "Document"}
        className="m-0 h-dvh max-h-dvh w-full max-w-none border-0 bg-neutral-950 p-0 text-white backdrop:bg-black/80 open:flex open:flex-col sm:m-auto sm:h-[min(92dvh,52rem)] sm:max-h-[92dvh] sm:w-[min(100%-1.5rem,56rem)] sm:rounded-2xl"
        onClose={close}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            close();
          }
        }}
      >
        {current ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-3 sm:pt-3">
              <button
                type="button"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-white/90 hover:bg-white/10"
                aria-label="Închide"
                onClick={close}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-5" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
              <div className="min-w-0 flex-1 text-center">
                {many ? (
                  <p className="text-sm font-medium">
                    {index + 1} din {files.length}
                  </p>
                ) : (
                  <p className="truncate text-sm font-medium">{current.filename}</p>
                )}
                {many ? (
                  <p className="truncate text-xs text-white/60">{current.filename}</p>
                ) : null}
              </div>
              <a
                href={`${viewUrl(current.id)}?download=1`}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-white/90 hover:bg-white/10"
                aria-label="Descarcă"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-5" aria-hidden>
                  <path d="M12 3v12" />
                  <path d="m7 11 5 5 5-5" />
                  <path d="M5 21h14" />
                </svg>
              </a>
            </div>
            <div
              className="relative flex min-h-0 flex-1 items-center justify-center px-1"
              onTouchStart={(event) => {
                // Pinch / multi-touch must not change slides.
                if (event.touches.length !== 1) {
                  ignoreSwipe.current = true;
                  touchStart.current = null;
                  return;
                }
                ignoreSwipe.current = false;
                const touch = event.touches[0];
                touchStart.current = { x: touch.clientX, y: touch.clientY };
              }}
              onTouchMove={(event) => {
                if (event.touches.length > 1) {
                  ignoreSwipe.current = true;
                  touchStart.current = null;
                }
              }}
              onTouchEnd={(event) => {
                const start = touchStart.current;
                touchStart.current = null;
                if (ignoreSwipe.current || !start || !many) {
                  ignoreSwipe.current = false;
                  return;
                }
                // Browser page zoom: panning should not flip files.
                if (
                  typeof window !== "undefined" &&
                  window.visualViewport &&
                  window.visualViewport.scale > 1.01
                ) {
                  return;
                }
                const end = event.changedTouches[0];
                if (!end) {
                  return;
                }
                const dx = end.clientX - start.x;
                const dy = end.clientY - start.y;
                // Only clear horizontal swipes; vertical/diagonal pans stay put.
                if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy)) {
                  return;
                }
                if (dx > 0) {
                  step(-1);
                } else {
                  step(1);
                }
              }}
              onTouchCancel={() => {
                ignoreSwipe.current = false;
                touchStart.current = null;
              }}
            >
              {many ? (
                <>
                  <button
                    type="button"
                    className="absolute top-1/2 left-1 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-2xl text-white hover:bg-black/55"
                    aria-label="Fișierul anterior"
                    onClick={() => step(-1)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="absolute top-1/2 right-1 z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-2xl text-white hover:bg-black/55"
                    aria-label="Fișierul următor"
                    onClick={() => step(1)}
                  >
                    ›
                  </button>
                </>
              ) : null}
              <FileView
                key={current.id}
                file={current}
                preferNativePdf={preferNativePdf}
                onOpenNativePdf={() => {
                  leftForNativePdf.current = true;
                }}
              />
            </div>
            {many ? (
              <div className="flex gap-2 overflow-x-auto px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {files.map((file, fileIndex) => {
                  const kind = previewKind(file.filename, file.mimeType);
                  const selected = fileIndex === index;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      aria-label={`${file.filename}, ${fileIndex + 1} din ${files.length}`}
                      aria-current={selected}
                      className={
                        selected
                          ? "size-14 shrink-0 overflow-hidden rounded-lg ring-2 ring-white"
                          : "size-14 shrink-0 overflow-hidden rounded-lg opacity-50"
                      }
                      onClick={() => setIndex(fileIndex)}
                    >
                      {kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={viewUrl(file.id)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-white/10 text-[10px] text-white/80">
                          <PdfGlyph className="size-5" />
                          {kindLabel[kind] ?? "Fișier"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="pb-[max(0.75rem,env(safe-area-inset-bottom))]" />
            )}
          </div>
        ) : null}
      </dialog>
    </>
  );
}
