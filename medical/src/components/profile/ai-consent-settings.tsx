"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { hasConsent } from "@/lib/assistant/chat-session";
import { loadConsent, saveConsent } from "@/lib/assistant/preferences-sync";

export function AiConsentSettings({ userId }: { userId: string }) {
  const [consented, setConsented] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadConsent(userId).then((consent) => {
      if (active) setConsented(hasConsent(consent));
    });
    return () => {
      active = false;
    };
  }, [userId]);

  async function revoke() {
    setPending(true);
    setError(null);
    const saved = await saveConsent(userId, false);
    setConsented(false);
    setPending(false);
    if (!saved) {
      setError("Acordul a fost retras pe acest dispozitiv, dar nu a putut fi salvat în cont.");
    }
  }

  if (consented === null) {
    return <p className="text-muted-foreground">Se verifică acordul…</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <p>
        {consented
          ? "Ai acceptat trimiterea datelor relevante din dosar către Google Gemini."
          : "Acordul pentru asistentul AI nu este activ."}
      </p>
      {consented ? (
        <Button type="button" variant="outline" className="sm:w-fit" loading={pending} onClick={() => void revoke()}>
          Retrage acordul
        </Button>
      ) : (
        <Link href="/assistant" className="inline-flex min-h-11 w-fit items-center font-medium text-primary">
          Deschide Asistentul
        </Link>
      )}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
