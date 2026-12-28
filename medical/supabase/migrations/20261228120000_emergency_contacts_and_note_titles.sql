-- Emergency contacts, explicit "no known allergies" and titled manual notes.

alter table public.profiles
  add column if not exists no_known_allergies boolean not null default false,
  add column if not exists emergency_contact_name text
    check (emergency_contact_name is null or char_length(emergency_contact_name) <= 160),
  add column if not exists emergency_contact_phone text
    check (emergency_contact_phone is null or char_length(emergency_contact_phone) <= 40),
  add column if not exists family_doctor text
    check (family_doctor is null or char_length(family_doctor) <= 160),
  add column if not exists family_doctor_phone text
    check (family_doctor_phone is null or char_length(family_doctor_phone) <= 40);

alter table public.consultations
  add column if not exists title text
    check (title is null or char_length(btrim(title)) between 1 and 160),
  add column if not exists category text
    check (category is null or char_length(category) <= 80);
