import { Suspense } from "react";

import { BackLink } from "@/components/layout/back-link";
import { PageFallback } from "@/components/layout/page-fallback";
import {
  FamilyManager,
  type AccessProfile,
  type FamilyInvite,
  type FamilyMember,
  type ProfileGrant,
} from "@/components/family/family-manager";
import { getPageFamilyAccess, type FamilyRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Familie",
};

export const instant = false;

const roles: FamilyRole[] = ["admin", "editor", "viewer"];

function asRole(value: string): FamilyRole {
  return roles.includes(value as FamilyRole) ? (value as FamilyRole) : "viewer";
}

export default function FamilyPage() {
  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/profile" label="Cont" />
      <h1 className="text-2xl font-semibold tracking-tight">Familie și acces</h1>
      <Suspense fallback={<PageFallback label="Se încarcă familia…" />}>
        <FamilySection />
      </Suspense>
    </div>
  );
}

async function FamilySection() {
  const access = await getPageFamilyAccess();
  if (!access.familyId || !access.role) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {access.error}
      </p>
    );
  }

  const supabase = await createClient();
  const isAdmin = access.role === "admin";
  const [familyResult, membersResult, invitesResult, profilesResult, grantsResult] =
    await Promise.all([
      supabase.from("families").select("name").eq("id", access.familyId).maybeSingle(),
      supabase
        .from("family_members")
        .select("user_id, email, role")
        .eq("family_id", access.familyId)
        .order("email", { ascending: true }),
      isAdmin
        ? supabase
            .from("family_invites")
            .select("email, role")
            .eq("family_id", access.familyId)
            .order("email", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      isAdmin
        ? supabase
            .from("profiles")
            .select("id, display_name")
            .eq("family_id", access.familyId)
            .order("display_name", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      isAdmin
        ? supabase.from("profile_access").select("profile_id, user_id")
        : Promise.resolve({ data: [], error: null }),
    ]);

  const listError = familyResult.error ?? membersResult.error ?? invitesResult.error;
  if (listError) {
    console.error("familyPage", listError.code);
    return (
      <p role="alert" className="text-sm text-destructive">
        Familia nu a putut fi încărcată. Aplică migrația pentru accesul membrilor.
      </p>
    );
  }

  const family = familyResult.data as { name: string } | null;
  const members = ((membersResult.data ?? []) as {
    user_id: string;
    email: string | null;
    role: string;
  }[]).map(
    (member): FamilyMember => ({
      user_id: member.user_id,
      email: member.email,
      role: asRole(member.role),
    }),
  );
  const invites = ((invitesResult.data ?? []) as { email: string; role: string }[]).map(
    (invite): FamilyInvite => ({
      email: invite.email,
      role: asRole(invite.role),
    }),
  );

  let profiles: AccessProfile[] = [];
  let grants: ProfileGrant[] = [];
  let accessNote: string | null = null;
  if (isAdmin) {
    if (profilesResult.error) {
      console.error("familyProfiles", profilesResult.error.code);
      accessNote = "Profilurile nu au putut fi încărcate.";
    } else {
      profiles = (profilesResult.data ?? []) as AccessProfile[];
    }
    if (grantsResult.error) {
      console.error("familyGrants", grantsResult.error.code);
      accessNote = "Accesul pe persoane nu a putut fi încărcat. Încearcă din nou.";
    } else {
      grants = (grantsResult.data ?? []) as ProfileGrant[];
    }
  }

  const roleNote =
    access.role === "viewer"
      ? "Ai rol de vizualizare: poți citi persoanele bifate pentru tine, dar nu poți adăuga sau modifica înregistrări."
      : access.role === "editor"
        ? "Ai rol de editor: poți modifica înregistrările persoanelor bifate pentru tine."
        : null;

  return (
    <FamilyManager
      name={family?.name ?? "Familie"}
      members={members}
      invites={invites}
      profiles={profiles}
      grants={grants}
      accessNote={accessNote}
      isAdmin={access.role === "admin"}
      roleNote={roleNote}
    />
  );
}
