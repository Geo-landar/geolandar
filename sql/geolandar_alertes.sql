-- Geolandar — alertes e-mail et newsletter (offre Medium)
-- À coller dans Supabase > SQL Editor, puis « Run ». Sans danger si lancé deux fois.

-- 1. Préférences de chaque compte : alertes oui/non, newsletter oui/non,
--    et un jeton secret pour le lien « se désinscrire » des e-mails.
create table if not exists public.preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  alertes boolean not null default true,
  newsletter boolean not null default false,
  jeton uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
alter table public.preferences enable row level security;
drop policy if exists "preferences : lire les siennes" on public.preferences;
create policy "preferences : lire les siennes" on public.preferences for select using (auth.uid() = user_id);
drop policy if exists "preferences : créer les siennes" on public.preferences;
create policy "preferences : créer les siennes" on public.preferences for insert with check (auth.uid() = user_id);
drop policy if exists "preferences : modifier les siennes" on public.preferences;
create policy "preferences : modifier les siennes" on public.preferences for update using (auth.uid() = user_id);

-- 2. Pays suivis par chaque compte (bouton « Suivre ce pays »).
create table if not exists public.suivis (
  user_id uuid not null references auth.users(id) on delete cascade,
  pays text not null,
  cree_le timestamptz not null default now(),
  primary key (user_id, pays)
);
alter table public.suivis enable row level security;
drop policy if exists "suivis : lire les siens" on public.suivis;
create policy "suivis : lire les siens" on public.suivis for select using (auth.uid() = user_id);
drop policy if exists "suivis : ajouter les siens" on public.suivis;
create policy "suivis : ajouter les siens" on public.suivis for insert with check (auth.uid() = user_id);
drop policy if exists "suivis : retirer les siens" on public.suivis;
create policy "suivis : retirer les siens" on public.suivis for delete using (auth.uid() = user_id);

-- 3. Journal des e-mails déjà envoyés (pour ne jamais envoyer deux fois la même alerte).
--    Aucune lecture publique : seul le robot d'envoi y accède.
create table if not exists public.alertes_envoyees (
  user_id uuid not null references auth.users(id) on delete cascade,
  cle text not null,
  envoye_le timestamptz not null default now(),
  primary key (user_id, cle)
);
alter table public.alertes_envoyees enable row level security;

-- 4. Lien « se désinscrire » des e-mails : coupe alertes et newsletter, sans connexion.
create or replace function public.desinscrire(j uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.preferences set alertes = false, newsletter = false, updated_at = now() where jeton = j;
  return found;
end $$;
grant execute on function public.desinscrire(uuid) to anon, authenticated;

select 'Alertes prêtes' as resultat;
