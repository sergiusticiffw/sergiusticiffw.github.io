"use client";

import { Check, Copy, FileText, MessageSquarePlus, Send, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssistantAnswer } from "@/components/assistant/assistant-answer";
import { AssistantSources } from "@/components/assistant/assistant-sources";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  bindChatUser,
  chatSession,
  clearChatSession,
  hasConsent,
  readLocalConsent,
  loadChatForScope,
  loadChatSession,
  markInterrupted,
  readAssistantScope,
  saveChatForScope,
  saveChatSession,
  writeAssistantScope,
} from "@/lib/assistant/chat-session";
import {
  SLOW_REQUEST_MS,
  nextChatModel,
  retryModelLabel,
} from "@/lib/assistant/models";
import { pullPreferences, saveConsent } from "@/lib/assistant/preferences-sync";
import type { AssistantResult, AssistantTurn } from "@/lib/assistant/types";
import { formatDurationUntil } from "@/lib/format";

const STOPPED = "Oprit înainte de răspuns.";

const chip =
  "min-h-11 shrink-0 rounded-full px-3.5 py-1 text-sm whitespace-nowrap";
const chipOn = `${chip} border-2 border-primary bg-primary/10 font-semibold`;
const chipOff = `${chip} border text-muted-foreground hover:bg-muted`;

type FocusRecord = { id: string; title: string; profileId: string };

/**
 * Fixed, constrained request for the doctor-visit summary. It asks only for
 * what is already written in the records and for a source on every point.
 */
function visitPrompt(name: string) {
  return `Pregătește un rezumat pentru vizita la medic a persoanei ${name}, folosind doar ce este notat în dosar: fișa de urgență, ultimele consultații și recomandările lor, analizele recente cu valorile și datele lor. Fă o listă scurtă, cu data fiecărui punct. Nu pune diagnostic, nu interpreta valorile și nu da sfaturi. Pentru fiecare punct citează înregistrarea sursă. Dacă o informație nu există în dosar, spune că lipsește.`;
}

/** Phone keyboards have no Shift key, so Enter must add a new line there. */
function enterSends() {
  try {
    return !window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return true;
  }
}

export function MedicalAssistant({
  enabled,
  suggestions,
  people = [],
  userId,
  initialPersonId,
  initialRecord,
}: {
  enabled: boolean;
  suggestions: string[];
  people?: { id: string; display_name: string }[];
  userId?: string;
  initialPersonId?: string;
  initialRecord?: FocusRecord;
}) {
  const [focus, setFocus] = useState<FocusRecord | null>(initialRecord ?? null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<AssistantTurn[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedModel, setFailedModel] = useState<string | null>(null);
  const [quotaUntil, setQuotaUntil] = useState<number | null>(null);
  const [profileScope, setProfileScope] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attemptModel, setAttemptModel] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimerRef = useRef<number | null>(null);

  function clearSlowTimer() {
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    setSlow(false);
  }

  useEffect(() => {
    setReady(false);
    let cancelled = false;

    async function hydrate() {
      bindChatUser(userId);
      if (userId) {
        await pullPreferences(userId);
      }
      if (cancelled) {
        return;
      }

      const requested =
        initialPersonId && people.some((person) => person.id === initialPersonId)
          ? initialPersonId
          : null;
      const saved = readAssistantScope();
      const active =
        requested ??
        (saved && people.some((person) => person.id === saved) ? saved : null);

      if (requested || !(saved && people.some((person) => person.id === saved))) {
        writeAssistantScope(active);
      }

      setProfileScope(active);
      const stored = loadChatSession(active);
      setMessages(stored.messages);
      setError(stored.error);
      setFailedModel(stored.failedModel);
      setPending(false);

      setConsented(hasConsent(readLocalConsent(userId)));
      setReady(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [people, userId, initialPersonId]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    Object.assign(chatSession, { messages, error, failedModel, awaiting: pending });
    saveChatSession();
  }, [ready, messages, error, failedModel, pending]);

  useEffect(() => {
    return () => {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
      }
      const controller = abortRef.current;
      abortRef.current = null;
      controller?.abort();
      Object.assign(chatSession, markInterrupted(chatSession));
      saveChatSession();
    };
  }, []);

  useEffect(() => {
    const log = logRef.current;
    if (log && messages.length > 0) {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages, pending, error, ready]);

  function chooseScope(next: string | null) {
    if (next === profileScope) {
      return;
    }

    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    clearSlowTimer();

    Object.assign(chatSession, { messages, error, failedModel, awaiting: pending });
    if (pending) {
      Object.assign(chatSession, markInterrupted(chatSession));
    }
    saveChatForScope(profileScope);

    if (focus && focus.profileId !== next) {
      setFocus(null);
    }
    writeAssistantScope(next);
    const stored = loadChatForScope(next);
    setProfileScope(next);
    setMessages(stored.messages);
    setError(stored.error);
    setFailedModel(stored.failedModel);
    setQuotaUntil(null);
    setAttemptModel(null);
    setPending(false);
  }

  function acceptConsent() {
    void saveConsent(userId, true);
    setConsented(true);
  }

  async function ask(turns: AssistantTurn[], preferModel?: string) {
    const previous = abortRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    previous?.abort();

    clearSlowTimer();
    setAttemptModel(preferModel ?? null);
    slowTimerRef.current = window.setTimeout(() => {
      slowTimerRef.current = null;
      setSlow(true);
    }, SLOW_REQUEST_MS);

    setError(null);
    setFailedModel(null);
    setQuotaUntil(null);
    setPending(true);
    Object.assign(chatSession, { messages: turns, error: null, failedModel: null, awaiting: true });
    saveChatSession();

    try {
      const result = await askAssistant(
        turns,
        preferModel,
        profileScope,
        controller.signal,
        focus?.id,
      );
      controller.signal.throwIfAborted();
      if (result.error || !result.answer) {
        setError(result.error ?? "Asistentul nu a răspuns.");
        setFailedModel(result.failedModel ?? preferModel ?? null);
        setQuotaUntil(result.quota?.until ?? null);
        return;
      }
      setMessages([
        ...turns,
        {
          role: "assistant",
          text: result.answer,
          ...(result.sources && result.sources.length > 0
            ? { sources: result.sources }
            : {}),
          ...(result.model ? { model: result.model } : {}),
        },
      ]);
      setError(null);
      setFailedModel(null);
      setQuotaUntil(null);
    } catch (askError) {
      // A newer request (model switch, new chat) took over; it owns the state now.
      if (abortRef.current !== controller) {
        return;
      }
      if (controller.signal.aborted) {
        setError(STOPPED);
        setFailedModel(preferModel ?? null);
        return;
      }
      setError(
        askError instanceof Error &&
          askError.message &&
          !/digest|server action/i.test(askError.message)
          ? askError.message
          : "Asistentul nu a putut consulta documentele. Reîncearcă.",
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        clearSlowTimer();
        setPending(false);
      }
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || pending || !consented) {
      return;
    }
    const next = [...messages, { role: "user" as const, text: question }];
    setMessages(next);
    setInput("");
    await ask(next);
  }

  async function retry(preferModel?: string) {
    const last = messages.at(-1);
    if (!last || last.role !== "user" || pending) {
      return;
    }
    await ask(messages, preferModel);
  }

  const scopedPerson = profileScope
    ? (people.find((person) => person.id === profileScope) ?? null)
    : people.length === 1
      ? people[0]
      : null;
  const canRetry = Boolean(error) && messages.at(-1)?.role === "user" && !pending;
  const altModel = canRetry ? nextChatModel(failedModel) : null;
  const slowAlt = pending && slow ? nextChatModel(attemptModel) : null;
  const quotaWait =
    quotaUntil && quotaUntil > Date.now()
      ? formatDurationUntil(quotaUntil)
      : null;

  if (!enabled) {
    return (
      <div className="flex flex-1 flex-col items-start gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Asistent</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Adaugă cheia Gemini în <span className="font-medium">GEMINI_API_KEY</span>{" "}
          pe server ca să poți întreba despre documentele din dosar. Cheia
          rămâne doar pe server. Folosește un plan Gemini cu facturare: pe
          planul gratuit Google poate folosi întrebările pentru îmbunătățirea
          produselor sale.
        </p>
      </div>
    );
  }

  if (consented === null) {
    return <h1 className="text-2xl font-semibold tracking-tight">Asistent</h1>;
  }

  if (!consented) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-start gap-4 overflow-y-auto">
        <h1 className="text-2xl font-semibold tracking-tight">Asistent</h1>
        <div className="flex max-w-md flex-col gap-3 rounded-xl border bg-card p-4">
          <h2 className="text-base font-semibold">
            Înainte să folosești asistentul AI
          </h2>
          <p className="text-base text-muted-foreground">
            Când pui o întrebare, textul întrebării și informațiile relevante
            din dosar sunt trimise către Google Gemini ca să fie rezumate:
            numele persoanelor, fișa de urgență (alergii, afecțiuni,
            grupa de sânge), notele consultațiilor, valorile
            analizelor și textul extras din documente. Fișierele originale și
            codurile IDNP nu sunt trimise.
          </p>
          <p className="text-base text-muted-foreground">
            Răspunsurile sunt generate automat, pot conține greșeli și nu
            înlocuiesc medicul. Asistentul nu modifică dosarul.
          </p>
          <Button type="button" className="h-11" onClick={acceptConsent}>
            Am înțeles, folosesc asistentul
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex min-h-11 shrink-0 items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Asistent</h1>
        {messages.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => setConfirmNew(true)}
          >
            <MessageSquarePlus aria-hidden />
            Chat nou
          </Button>
        ) : null}
      </div>
      {people.length > 1 ? (
        <div className="-mx-4 mb-2 flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            className={profileScope == null ? chipOn : chipOff}
            aria-pressed={profileScope == null}
            onClick={() => chooseScope(null)}
          >
            Toți
          </button>
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              className={profileScope === person.id ? chipOn : chipOff}
              aria-pressed={profileScope === person.id}
              onClick={() => chooseScope(person.id)}
            >
              {person.display_name}
            </button>
          ))}
        </div>
      ) : null}
      {focus ? (
        <div className="mb-2 flex shrink-0 items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 pl-3">
          <FileText className="size-4 shrink-0 text-primary" aria-hidden />
          <Link href={`/records/${focus.id}`} className="min-w-0 flex-1 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">Întrebi despre</span>
            <span className="block truncate font-medium">{focus.title}</span>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Renunță la acest document"
            onClick={() => setFocus(null)}
          >
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Conversație cu asistentul"
        className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain pb-3"
      >
        {focus && !pending ? (
          <div className="flex flex-wrap gap-2">
            {[
              `Rezumă pe scurt documentul „${focus.title}”.`,
              `Ce recomandări sunt notate în documentul „${focus.title}”?`,
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="min-h-11 rounded-lg border bg-card px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  void send(prompt);
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
        ) : null}
        {messages.length === 0 ? focus ? null : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Întreabă despre dosar. Răspunsul vine din câmpurile salvate, nu
              din fișier.
            </p>
            {scopedPerson ? (
              <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="text-base font-semibold">
                  Pregătește vizita la medic
                </p>
                <p className="text-sm text-muted-foreground">
                  Un rezumat generat de AI din ce este notat în dosarul lui{" "}
                  {scopedPerson.display_name}, cu trimitere la fiecare
                  înregistrare. Nu pune diagnostic și nu dă sfaturi.
                </p>
                <Button
                  type="button"
                  className="h-11 sm:w-fit"
                  disabled={pending}
                  onClick={() => {
                    void send(visitPrompt(scopedPerson.display_name));
                  }}
                >
                  Generează rezumatul
                </Button>
              </div>
            ) : null}
            {suggestions.length > 0 ? (
              <div className="flex flex-col gap-2">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={pending}
                    className="min-h-11 rounded-lg border px-3 py-2 text-left text-base hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
                    onClick={() => {
                      void send(prompt);
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          messages.map((message, index) =>
            message.role === "user" ? (
              <div
                key={`${message.role}-${index}`}
                className="flex items-center justify-end gap-1"
              >
                <CopyButton text={message.text} label="Copiază întrebarea" iconOnly />
                <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                  {message.text}
                </p>
              </div>
            ) : (
              <div key={`${message.role}-${index}`} className="flex justify-start">
                <div className="max-w-[92%] rounded-2xl border bg-card px-3.5 py-2.5 text-sm shadow-sm">
                  <p className="mb-1.5 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    Generat de AI
                  </p>
                  <AssistantAnswer text={message.text} />
                  {message.sources ? (
                    <AssistantSources sources={message.sources} />
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <CopyButton text={message.text} label="Copiază răspunsul" />
                  </div>
                </div>
              </div>
            ),
          )
        )}
        {pending ? (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl border bg-card px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <p>Caut în documente…</p>
              {slowAlt ? (
                <div className="mt-1.5 flex flex-col items-start gap-1.5 text-xs">
                  <span>Durează mai mult decât de obicei.</span>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    onClick={() => {
                      void ask(messages, slowAlt);
                    }}
                  >
                    <RetryIcon />
                    Reîncearcă cu un model mai mic: {retryModelLabel(slowAlt)}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="flex justify-start">
            <div className="max-w-[92%]">
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
              {quotaWait ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Estimare reset: ~{quotaWait}
                </p>
              ) : null}
              {canRetry ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <button
                    type="button"
                    disabled={pending}
                    className="inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground disabled:opacity-50"
                    onClick={() => {
                      void retry();
                    }}
                  >
                    <RetryIcon />
                    Reîncearcă
                  </button>
                  {altModel ? (
                    <button
                      type="button"
                      disabled={pending}
                      className="inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground disabled:opacity-50"
                      onClick={() => {
                        void retry(altModel);
                      }}
                    >
                      <RetryIcon />
                      Reîncearcă cu {retryModelLabel(altModel)}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <form
        className="flex shrink-0 items-end gap-2 border-t bg-background pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <Textarea
          value={input}
          rows={1}
          placeholder={focus ? "Întreabă despre acest document…" : "Întreabă despre dosar…"}
          aria-label="Mesaj"
          className="max-h-32 min-h-11 flex-1 resize-none"
          disabled={pending}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && enterSends()) {
              event.preventDefault();
              void send(input);
            }
          }}
        />
        {pending ? (
          <Button type="button" variant="outline" className="h-11" onClick={stop}>
            Oprește
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Trimite"
            disabled={input.trim().length === 0}
          >
            <Send aria-hidden />
          </Button>
        )}
      </form>
      <p className="shrink-0 pt-1.5 text-center text-[11px] leading-tight text-muted-foreground">
        Răspuns AI (Google Gemini). Poate greși și nu înlocuiește medicul.
      </p>
      <ConfirmDialog
        open={confirmNew}
        title="Începi un chat nou?"
        description="Conversația de acum va fi ștearsă."
        confirmLabel="Chat nou"
        onCancel={() => setConfirmNew(false)}
        onConfirm={() => {
          setConfirmNew(false);
          const controller = abortRef.current;
          abortRef.current = null;
          controller?.abort();
          clearSlowTimer();
          clearChatSession();
          setMessages([]);
          setError(null);
          setFailedModel(null);
          setQuotaUntil(null);
          setPending(false);
        }}
      />
    </div>
  );
}

async function askAssistant(
  messages: AssistantTurn[],
  preferModel: string | undefined,
  profileScope: string | null,
  signal: AbortSignal,
  recordId?: string,
): Promise<AssistantResult> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, preferModel, profileScope, recordId }),
    signal,
  });
  if (signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const payload = (await response.json().catch(() => null)) as AssistantResult | null;
  if (!payload) {
    return { error: "Asistentul nu a putut consulta documentele." };
  }
  return payload;
}

function CopyButton({
  text,
  label,
  iconOnly = false,
}: {
  text: string;
  label: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked (insecure context or denied permission).
    }
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={copied ? "Copiat" : label}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      onClick={() => {
        void copy();
      }}
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
      {iconOnly ? null : <span>{copied ? "Copiat" : "Copiază"}</span>}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copiat" : ""}
      </span>
    </button>
  );
}

function RetryIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
      aria-hidden
    >
      <path d="M21 12a9 9 0 1 1-3.2-6.9" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}
