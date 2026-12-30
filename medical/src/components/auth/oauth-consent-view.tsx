"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { markUnlocked } from "@/lib/biometric-lock";
import { createClient } from "@/lib/supabase/client";
import { loginSchema } from "@/lib/validation/auth";

type ConsentRequest = {
  appName: string;
  email: string;
  redirectHost: string;
};

type Problem = "invalid" | "failed" | "framed";

type View =
  | { kind: "loading" }
  | { kind: "signIn" }
  | { kind: "consent"; request: ConsentRequest }
  | { kind: "problem"; problem: Problem };

const leaveTo = (redirectUrl: string) => {
  const url = new URL(redirectUrl);
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    throw new Error("Unexpected redirect address");
  }
  window.location.assign(url.href);
};

async function loadView(id: string): Promise<View> {
  if (window.top !== window.self) return { kind: "problem", problem: "framed" };
  if (!id) return { kind: "problem", problem: "invalid" };

  const supabase = createClient();
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.user) return { kind: "signIn" };

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return { kind: "problem", problem: "invalid" };
  if (!("authorization_id" in data)) {
    leaveTo(data.redirect_url);
    return { kind: "loading" };
  }
  return {
    kind: "consent",
    request: {
      appName: data.client.name || data.client.id,
      email: data.user.email,
      redirectHost: new URL(data.redirect_uri).host,
    },
  };
}

const PROBLEM_TEXT: Record<Problem, string> = {
  invalid: "Cererea de acces nu este validă sau a expirat.",
  failed: "Cererea de acces nu a putut fi încărcată. Încearcă din nou.",
  framed: "Pagina de acord nu poate fi deschisă într-un cadru.",
};

export function OAuthConsentView() {
  const searchParams = useSearchParams();
  const id = searchParams.get("authorization_id") || "";
  const [view, setView] = useState<View>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const reload = () => {
    loadView(id)
      .catch((): View => ({ kind: "problem", problem: "failed" }))
      .then(setView);
  };

  useEffect(() => {
    let cancelled = false;
    loadView(id)
      .catch((): View => ({ kind: "problem", problem: "failed" }))
      .then((next) => {
        if (!cancelled) setView(next);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    setFormError(null);
    try {
      await action();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const signInPassword = () =>
    run(async () => {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setFormError("Verifică emailul și parola.");
        setBusy(false);
        return;
      }
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
      if (error) {
        setFormError("Emailul sau parola nu sunt corecte.");
        setBusy(false);
        return;
      }
      if (data.user) markUnlocked(data.user.id);
      setBusy(false);
      reload();
    });

  const signInPasskey = () =>
    run(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) {
        setFormError(error.message || "Autentificarea cu passkey a eșuat.");
        setBusy(false);
        return;
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) markUnlocked(user.id);
      setBusy(false);
      reload();
    });

  const decide = (approve: boolean) =>
    run(async () => {
      const { oauth } = createClient().auth;
      const options = { skipBrowserRedirect: true };
      const { data, error } = approve
        ? await oauth.approveAuthorization(id, options)
        : await oauth.denyAuthorization(id, options);
      if (error || !data) throw error ?? new Error("consent");
      leaveTo(data.redirect_url);
    });

  if (view.kind === "loading") {
    return (
      <p role="status" className="text-center text-sm text-muted-foreground">
        Se încarcă…
      </p>
    );
  }

  if (view.kind === "problem") {
    return (
      <p role="alert" className="text-center text-sm leading-relaxed">
        {PROBLEM_TEXT[view.problem]}
      </p>
    );
  }

  if (view.kind === "signIn") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed">
          Autentifică-te ca să aprobi accesul de citire.
        </p>
        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={busy}
          onClick={signInPasskey}
        >
          Intră cu passkey / amprentă
        </Button>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void signInPassword();
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="oauth-email">Email</Label>
            <Input
              id="oauth-email"
              type="email"
              autoComplete="username webauthn"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="oauth-password">Parolă</Label>
            <Input
              id="oauth-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <Button type="submit" className="h-11 w-full" loading={busy} disabled={busy}>
            Intră în cont
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed">
        <strong>{view.request.appName}</strong> cere acces de citire la dosarul medical.
      </p>
      <ul className="flex flex-col gap-2 text-sm leading-relaxed">
        <li>Poate citi înregistrările medicale, analizele și cardurile de urgență.</li>
        <li>Nu vede IDNP, actele de identitate, Google Drive și nu poate modifica dosarul.</li>
      </ul>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Cont</dt>
        <dd className="break-all text-right">{view.request.email}</dd>
        <dt className="text-muted-foreground">Redirecționare</dt>
        <dd className="break-all text-right">{view.request.redirectHost}</dd>
      </dl>
      <Button type="button" className="h-11 w-full" disabled={busy} onClick={() => decide(true)}>
        Permite
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        disabled={busy}
        onClick={() => decide(false)}
      >
        Refuză
      </Button>
      {failed ? (
        <p role="alert" className="text-center text-sm text-destructive">
          Acțiunea nu a reușit. Încearcă din nou.
        </p>
      ) : null}
    </div>
  );
}
