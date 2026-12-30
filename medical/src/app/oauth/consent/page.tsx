import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { OAuthConsentView } from "@/components/auth/oauth-consent-view";

export const metadata = {
  title: "Acces extern",
};

export default function OAuthConsentPage() {
  return (
    <AuthShell
      title="Acces extern"
      description="O aplicație cere acces de citire la dosarul medical."
    >
      <Suspense fallback={<p className="text-sm text-muted-foreground">Se încarcă…</p>}>
        <OAuthConsentView />
      </Suspense>
    </AuthShell>
  );
}
