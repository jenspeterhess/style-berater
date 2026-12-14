-- Pinterest-Anbindung: Zugang je Person (nur für den Server lesbar), gemerkte Pins und ein Stil-Profil.

create table if not exists public.pinterest_accounts (
  person_id uuid primary key references public.people (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  username text,
  board_id text,
  board_name text,
  synced_at timestamptz,
  created_at timestamptz not null default now()
);
-- Die Zugangsdaten zu Pinterest verlassen den Server nie: RLS ohne Regel, keine Rechte für den Browser.
alter table public.pinterest_accounts enable row level security;
revoke all on public.pinterest_accounts from anon, authenticated;

create table if not exists public.pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  pin_id text not null,
  title text,
  link text,
  image_url text not null,
  advice jsonb,
  pinned_at timestamptz,
  created_at timestamptz not null default now(),
  unique (person_id, pin_id)
);
create index if not exists pins_person on public.pins (person_id, pinned_at desc);
alter table public.pins enable row level security;
-- Lesen und Entfernen darf das eigene Konto; angelegt und ausgewertet werden Pins nur vom Server.
create policy "read own pins" on public.pins for select to authenticated using (user_id = auth.uid());
create policy "delete own pins" on public.pins for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.pins to authenticated;

alter table public.people add column if not exists style_profile text;
alter table public.people add column if not exists style_profile_at timestamptz;
