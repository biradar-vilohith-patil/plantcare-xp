-- PlantCare XP — Supabase PostgreSQL schema
-- Apply with the Supabase SQL editor or `supabase db push`.

create extension if not exists pgcrypto;
create extension if not exists vector;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ── profiles ────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  garden_name text,
  bio text,
  notify_alerts boolean not null default true,
  notify_email boolean not null default false,
  weekly_summary boolean not null default true,
  appearance text not null default 'light' check (appearance in ('light', 'system')),
  units text not null default 'metric' check (units in ('metric', 'imperial')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── species reference ranges (public read) ──────────────────────────────────
create table if not exists public.plant_species (
  id uuid primary key default gen_random_uuid(),
  species text not null unique,
  common_name text,
  min_soil_moisture double precision,
  max_soil_moisture double precision,
  min_temperature double precision,
  max_temperature double precision,
  min_humidity double precision,
  max_humidity double precision,
  min_light double precision,
  max_light double precision,
  notes text,
  created_at timestamptz not null default now()
);

-- ── plants ──────────────────────────────────────────────────────────────────
create table if not exists public.plants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  species text,
  location text,
  image_url text,
  care_notes text,
  growth_stage text not null default 'unknown'
    check (growth_stage in ('seedling', 'vegetative', 'mature', 'unknown')),
  health_status text not null default 'unknown'
    check (health_status in ('healthy', 'warning', 'critical', 'unknown')),
  health_reason text,
  last_reading_at timestamptz,
  date_added timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists plants_user_idx on public.plants(user_id);

-- ── devices ─────────────────────────────────────────────────────────────────
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  device_id text not null unique,
  device_name text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  key_prefix text,
  api_key_hash text not null,
  last_seen_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists devices_user_idx on public.devices(user_id);
create index if not exists devices_plant_idx on public.devices(plant_id);

-- ── sensor readings ─────────────────────────────────────────────────────────
create table if not exists public.sensor_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.plants(id) on delete cascade,
  device_id text,
  soil_moisture double precision,
  temperature double precision,
  humidity double precision,
  light_intensity double precision,
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  source text not null default 'device' check (source in ('device', 'sample')),
  quality text not null default 'ok' check (quality in ('ok', 'partial')),
  missing_fields text,
  created_at timestamptz not null default now()
);
create index if not exists sensor_readings_plant_time_idx on public.sensor_readings(plant_id, recorded_at desc);
create index if not exists sensor_readings_user_idx on public.sensor_readings(user_id);

-- ── health assessments ──────────────────────────────────────────────────────
create table if not exists public.plant_health_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.plants(id) on delete cascade,
  reading_id uuid references public.sensor_readings(id) on delete set null,
  status text not null check (status in ('healthy', 'warning', 'critical', 'unknown')),
  summary text,
  issues_json jsonb not null default '[]'::jsonb,
  used_fallback boolean not null default false,
  assessed_at timestamptz not null default now()
);
create index if not exists assessments_plant_idx on public.plant_health_assessments(plant_id, assessed_at desc);

-- ── alerts ──────────────────────────────────────────────────────────────────
create table if not exists public.plant_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid not null references public.plants(id) on delete cascade,
  plant_name text,
  alert_type text not null check (alert_type in ('soil_moisture', 'temperature', 'humidity', 'light', 'stale_data')),
  severity text not null check (severity in ('warning', 'critical')),
  message text not null,
  metric text,
  observed_value double precision,
  expected_range text,
  is_resolved boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists alerts_open_idx on public.plant_alerts(user_id, is_resolved);
create unique index if not exists alerts_one_open_per_type
  on public.plant_alerts(plant_id, alert_type) where is_resolved = false;

-- ── care activities + gamification ──────────────────────────────────────────
create table if not exists public.care_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  plant_name text,
  activity_type text not null
    check (activity_type in ('watering', 'inspection', 'alert_review', 'fertilizing', 'repotting', 'pruning', 'task')),
  description text,
  completed_at timestamptz not null default now(),
  xp_awarded integer not null default 0,
  dedupe_key text,
  created_at timestamptz not null default now()
);
create index if not exists activities_user_time_idx on public.care_activities(user_id, completed_at desc);

create table if not exists public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id uuid references public.care_activities(id) on delete set null,
  activity_type text,
  plant_id uuid,
  xp_earned integer not null,
  reason text,
  dedupe_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists xp_dedupe_idx on public.xp_transactions(user_id, dedupe_key) where dedupe_key is not null;

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  xp_requirement integer not null default 0,
  criteria text not null,
  icon text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  achievement_name text,
  earned_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

-- ── machine learning ────────────────────────────────────────────────────────
create table if not exists public.datasets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  source text,
  license text,
  file_sha256 text,
  row_count integer,
  column_count integer,
  columns_json jsonb,
  target_column text not null,
  task_type text check (task_type in ('classification', 'regression')),
  stats_json jsonb,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.ml_models (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  version integer not null,
  algorithm text not null,
  algorithm_label text,
  task_type text not null check (task_type in ('classification', 'regression')),
  target_column text not null,
  feature_names_json jsonb not null default '[]'::jsonb,
  metrics_json jsonb,
  comparison_json jsonb,
  confusion_json jsonb,
  artifact_path text not null,
  dataset_id uuid references public.datasets(id) on delete set null,
  dataset_name text,
  row_count integer,
  trained_at timestamptz not null default now(),
  is_active boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, version)
);
create unique index if not exists ml_models_one_active on public.ml_models(user_id) where is_active = true;

create table if not exists public.plant_predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete cascade,
  plant_name text,
  model_id uuid references public.ml_models(id) on delete set null,
  model_name text,
  task_type text check (task_type in ('classification', 'regression')),
  prediction text not null,
  confidence double precision,
  detail_json jsonb,
  features_json jsonb,
  trigger text not null default 'manual' check (trigger in ('manual', 'reading')),
  created_at timestamptz not null default now()
);
create index if not exists predictions_plant_time_idx on public.plant_predictions(plant_id, created_at desc);

-- ── RAG knowledge base ──────────────────────────────────────────────────────
create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  source_url text,
  species text,
  content text,
  storage_path text,
  license_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  doc_title text,
  source_url text,
  species text,
  content text not null,
  chunk_index integer not null default 0,
  embedding vector(1536),
  created_at timestamptz not null default now()
);
create index if not exists knowledge_chunks_doc_idx on public.knowledge_chunks(document_id);
create index if not exists knowledge_chunks_embedding_idx
  on public.knowledge_chunks using ivfflat (embedding vector_cosine_ops) with (lists = 100);

-- ── conversations ───────────────────────────────────────────────────────────
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  plant_name text,
  question text not null,
  answer text,
  sources jsonb not null default '[]'::jsonb,
  grounded boolean not null default false,
  retrieval_note text,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_session_idx on public.chat_messages(session_id, created_at);

-- ── updated_at triggers ─────────────────────────────────────────────────────
drop trigger if exists set_updated_at_profiles on public.profiles;
create trigger set_updated_at_profiles before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_user_settings on public.user_settings;
create trigger set_updated_at_user_settings before update on public.user_settings
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_plants on public.plants;
create trigger set_updated_at_plants before update on public.plants
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_devices on public.devices;
create trigger set_updated_at_devices before update on public.devices
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_plant_alerts on public.plant_alerts;
create trigger set_updated_at_plant_alerts before update on public.plant_alerts
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_chat_sessions on public.chat_sessions;
create trigger set_updated_at_chat_sessions before update on public.chat_sessions
  for each row execute function public.set_updated_at();

-- ── new auth user → profile + settings ──────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── pgvector similarity search ──────────────────────────────────────────────
create or replace function public.match_knowledge_chunks(
  query_embedding vector(1536),
  match_count integer default 4,
  p_user_id uuid default null
)
returns table (
  id uuid,
  document_id uuid,
  doc_title text,
  source_url text,
  species text,
  content text,
  similarity double precision
)
language sql stable as $$
  select c.id, c.document_id, c.doc_title, c.source_url, c.species, c.content,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.knowledge_chunks c
  where c.embedding is not null
    and (p_user_id is null or c.user_id is null or c.user_id = p_user_id)
  order by c.embedding <=> query_embedding
  limit match_count;
$$;