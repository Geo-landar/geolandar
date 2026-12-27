-- Geolandar — alertes e-mail, newsletter (offre Medium) et liste « Être prévenu du lancement »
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


-- 5. Liste « Être prévenu du lancement » : les visiteurs laissent leur e-mail
--    pour être prévenus de l'ouverture des formules payantes.
--    Personne ne peut lire la liste depuis le site : seule la fonction ci-dessous écrit dedans.
create table if not exists public.liste_attente (
  email text primary key,
  formule text not null default 'les deux',
  source text,
  cree_le timestamptz not null default now()
);
alter table public.liste_attente enable row level security;

create or replace function public.inscrire_attente(e text, f text default 'les deux', s text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if e is null or length(e) > 200 or e !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return false; end if;
  insert into public.liste_attente(email, formule, source)
  values (lower(trim(e)), coalesce(nullif(f, ''), 'les deux'), left(s, 60))
  on conflict (email) do nothing;
  return true;
end $$;
grant execute on function public.inscrire_attente(text, text, text) to anon, authenticated;

select 'Alertes et liste d''attente prêtes' as resultat;
