-- =====================================================================
--  HF Électrique : configuration Supabase
--  Supabase > SQL Editor > New query > collez tout > Run
--  Peut être relancé sans danger (rien n'est supprimé, sauf les anciennes règles recréées).
-- =====================================================================
--  AVANT DE LANCER : créez le compte admin
--  Supabase > Authentication > Users > Add user > Create new user
--    Email    : gritlialaeddine@gmail.com
--    Password : (choisissez un mot de passe fort)
--    Cochez "Auto Confirm User"
--  Puis, dans Authentication > Sign In / Providers, désactivez
--  "Allow new users to sign up" pour que personne d'autre ne puisse créer de compte.
-- =====================================================================


-- 1) TABLE DES PRODUITS --------------------------------------------------
create table if not exists public.products (
  id          bigint generated always as identity primary key,
  name        text        not null check (char_length(name) between 1 and 120),
  description text,
  category    text        not null check (char_length(category) between 1 and 60),
  tag         text,
  price       numeric(10,3) not null check (price >= 0),
  old_price   numeric(10,3) check (old_price is null or old_price >= 0),
  image_url   text,
  active      boolean     not null default true,
  created_at  timestamptz not null default now()
);

create index if not exists products_active_idx on public.products (active, id);


-- 2) SÉCURITÉ (RLS) : lecture publique des produits visibles,
--    écriture réservée à l'admin -------------------------------------------
alter table public.products enable row level security;

-- Tout le monde (la boutique et l'API de commande) voit les produits visibles
drop policy if exists "Public voit les produits actifs" on public.products;
create policy "Public voit les produits actifs"
  on public.products for select
  to anon, authenticated
  using (active = true);

-- L'admin voit aussi les produits masqués
drop policy if exists "Admin voit tout" on public.products;
create policy "Admin voit tout"
  on public.products for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- L'admin peut ajouter
drop policy if exists "Admin ajoute" on public.products;
create policy "Admin ajoute"
  on public.products for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- L'admin peut modifier
drop policy if exists "Admin modifie" on public.products;
create policy "Admin modifie"
  on public.products for update
  to authenticated
  using      ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- L'admin peut supprimer
drop policy if exists "Admin supprime" on public.products;
create policy "Admin supprime"
  on public.products for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');


-- 3) STOCKAGE DES PHOTOS (bucket "product-images") ---------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

-- Les photos sont visibles par tout le monde
drop policy if exists "Photos visibles par tous" on storage.objects;
create policy "Photos visibles par tous"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

-- Seul l'admin peut envoyer, remplacer ou supprimer des photos
drop policy if exists "Admin envoie des photos" on storage.objects;
create policy "Admin envoie des photos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and (auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin modifie des photos" on storage.objects;
create policy "Admin modifie des photos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and (auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin supprime des photos" on storage.objects;
create policy "Admin supprime des photos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and (auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');


-- 4) (FACULTATIF) PRODUITS D'EXEMPLE ------------------------------------------
-- Décommentez les lignes ci-dessous si vous voulez voir quelque chose dans la boutique.
-- insert into public.products (name, description, category, tag, price, old_price, active) values
--   ('Suspension Laiton Doré', 'Suspension artisanale en laiton.', 'Suspensions', 'Nouveau', 189, null, true),
--   ('Lampe de table Noir Mat', 'Lampe élégante pour bureau ou salon.', 'Lampes de table', 'Promo', 95, 120, true),
--   ('Lampadaire Arc', 'Lampadaire sur pied, finition dorée.', 'Lampadaires', null, 260, null, true);


-- 5) COLLECTIONS ----------------------------------------------------------
--    Les collections deviennent des données modifiables depuis l'admin.
--    Un produit appartient à une collection via products.category (= nom de la collection).
--    - Renommer une collection renomme automatiquement ses produits (ON UPDATE CASCADE).
--    - Supprimer une collection qui contient des produits est refusé (ON DELETE RESTRICT).
create table if not exists public.collections (
  id          bigint generated always as identity primary key,
  name        text not null unique check (char_length(name) between 1 and 60),
  description text check (description is null or char_length(description) <= 300),
  created_at  timestamptz not null default now()
);

-- Pas deux collections qui ne diffèrent que par la casse ("Lampes" / "lampes")
create unique index if not exists collections_name_lower_idx on public.collections (lower(name));
create index if not exists products_category_idx on public.products (category);

alter table public.collections enable row level security;

drop policy if exists "Public voit les collections" on public.collections;
create policy "Public voit les collections"
  on public.collections for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin ajoute collection" on public.collections;
create policy "Admin ajoute collection"
  on public.collections for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin modifie collection" on public.collections;
create policy "Admin modifie collection"
  on public.collections for update
  to authenticated
  using      ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin supprime collection" on public.collections;
create policy "Admin supprime collection"
  on public.collections for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- Collections de départ (uniquement si la table est vide : relancer ce script
-- ne ressuscite donc jamais une collection que vous avez supprimée)
insert into public.collections (name, description)
select v.name, v.description
from (values
  ('Suspensions',     'Des luminaires forts pour salles à manger et cuisines.'),
  ('Lampes de table', 'Une lumière douce et chaleureuse pour bureaux et chevets.'),
  ('Lampadaires',     'Une hauteur élégante pour vos espaces de vie.')
) as v(name, description)
where not exists (select 1 from public.collections);

-- Reprend les catégories déjà utilisées par vos produits existants
insert into public.collections (name)
select distinct category from public.products
on conflict do nothing;

-- Harmonise la casse si besoin ("suspensions" -> "Suspensions")
update public.products p
   set category = c.name
  from public.collections c
 where lower(p.category) = lower(c.name) and p.category <> c.name;

-- Lie les produits aux collections
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_category_fkey') then
    alter table public.products
      add constraint products_category_fkey
      foreign key (category) references public.collections (name)
      on update cascade on delete restrict;
  end if;
end $$;


-- 6) BANNIÈRE D'ACCUEIL (panneau d'affichage du hero) ----------------------
--    Une seule ligne (id = 1), modifiable depuis /admin > "Bannière d'accueil".
create table if not exists public.hero_settings (
  id              smallint primary key default 1 check (id = 1),
  enabled         boolean  not null default true,
  headline        text     default 'À la une' check (headline is null or char_length(headline) <= 40),
  collection      text,                                   -- null = toutes les collections
  max_items       smallint not null default 6   check (max_items between 1 and 12),
  interval_s      numeric(4,1) not null default 4 check (interval_s between 2 and 30),
  animation       text     not null default 'slats' check (animation in ('slats','slide','fade')),
  sort_by         text     not null default 'new'   check (sort_by in ('new','price_asc','price_desc','random')),
  show_image      boolean  not null default true,
  show_collection boolean  not null default true,
  show_price      boolean  not null default true,
  show_old_price  boolean  not null default true,
  show_tag        boolean  not null default true,
  updated_at      timestamptz not null default now()
);

alter table public.hero_settings enable row level security;

drop policy if exists "Public voit la banniere" on public.hero_settings;
create policy "Public voit la banniere"
  on public.hero_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin ajoute banniere" on public.hero_settings;
create policy "Admin ajoute banniere"
  on public.hero_settings for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin modifie banniere" on public.hero_settings;
create policy "Admin modifie banniere"
  on public.hero_settings for update
  to authenticated
  using      ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- Réglages de départ (n'écrase jamais vos réglages si vous relancez le script)
insert into public.hero_settings (id) values (1) on conflict (id) do nothing;

-- Suit les renommages de collection ; si la collection est supprimée -> "toutes"
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hero_settings_collection_fkey') then
    alter table public.hero_settings
      add constraint hero_settings_collection_fkey
      foreign key (collection) references public.collections (name)
      on update cascade on delete set null;
  end if;
end $$;


-- ============================================================
-- Messages du formulaire de contact
-- ============================================================
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  first_name text not null,
  last_name text not null,
  country text,
  phone text,
  email text not null,
  inquiry_type text,
  message text not null,
  newsletter boolean not null default false
);

alter table public.messages enable row level security;

-- Tout le monde peut envoyer un message
drop policy if exists "Public envoie un message" on public.messages;
create policy "Public envoie un message"
  on public.messages for insert
  to anon, authenticated
  with check (true);

-- Seul l'admin peut lire / supprimer les messages
drop policy if exists "Admin lit les messages" on public.messages;
create policy "Admin lit les messages"
  on public.messages for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

drop policy if exists "Admin supprime les messages" on public.messages;
create policy "Admin supprime les messages"
  on public.messages for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');


-- ============================================================
-- 7) AVIS CLIENTS (carrousel de la page d'accueil)
--    Les clients les déposent depuis la page Contact (rubrique « Donnez votre avis »).
--    L'admin peut aussi en ajouter / supprimer depuis /admin > "Avis clients".
-- ============================================================
create table if not exists public.reviews (
  id         bigint generated always as identity primary key,
  author     text        not null check (char_length(author) between 1 and 60),
  rating     smallint    not null default 5 check (rating between 1 and 5),
  comment    text        not null check (char_length(comment) between 1 and 500),
  created_at timestamptz not null default now()
);

alter table public.reviews enable row level security;

drop policy if exists "Public voit les avis" on public.reviews;
create policy "Public voit les avis"
  on public.reviews for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin ajoute un avis" on public.reviews;
create policy "Admin ajoute un avis"
  on public.reviews for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');

-- Les clients peuvent déposer un avis depuis la page Contact (via /api/review).
-- Les contrôles (nom, note 1-5, texte) sont aussi imposés par la table elle-même.
drop policy if exists "Public ajoute un avis" on public.reviews;
create policy "Public ajoute un avis"
  on public.reviews for insert
  to anon, authenticated
  with check (
    char_length(btrim(author)) between 1 and 60
    and rating between 1 and 5
    and char_length(btrim(comment)) between 1 and 500
  );

drop policy if exists "Admin supprime un avis" on public.reviews;
create policy "Admin supprime un avis"
  on public.reviews for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'gritlialaeddine@gmail.com');
