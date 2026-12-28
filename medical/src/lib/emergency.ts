export const EMERGENCY_EXTRA_COLUMNS =
  "no_known_allergies, emergency_contact_name, emergency_contact_phone, family_doctor, family_doctor_phone";

export type EmergencyExtras = {
  no_known_allergies?: boolean | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  family_doctor?: string | null;
  family_doctor_phone?: string | null;
};

export function allergyLabel(info: {
  allergies?: string | null;
  no_known_allergies?: boolean | null;
}) {
  const allergies = info.allergies?.trim();
  if (allergies) return allergies;
  return info.no_known_allergies ? "Fără alergii cunoscute" : "Necompletat";
}

export function telHref(phone: string | null | undefined) {
  const digits = phone?.replace(/[^\d+]/g, "") ?? "";
  return digits.replace(/\D/g, "").length >= 3 ? `tel:${digits}` : null;
}
