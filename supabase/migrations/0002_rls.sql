-- PlantCare XP — Row Level Security
-- Every personal table is scoped to auth.uid(). Server-generated rows
-- (readings, assessments, alerts, predictions, XP, achievements, models) are
-- written by the FastAPI backend with the service-role connection, which
-- bypasses RLS; users can only read and delete their own rows.

do $$
declare
  t text;
  crud_tables text[] := array['plants', 'devices'];
  read_delete_tables text[] := array[
    'sensor_readings', 'plant_health_assessments', 'plant_alerts', 'care_activities',
    'datasets', 'ml_models', 'plant_predictions', 'chat_sessions', 'chat_messages',
    'xp_transactions', 'user_achievements'
  ];
begin
  foreach t in array crud_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('create policy %I on public.%I for select using (user_id = auth.uid())', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('create policy %I on public.%I for insert with check (user_id = auth.uid())', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('create policy %I on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for delete using (user_id = auth.uid())', t || '_delete_own', t);
  end loop;

  foreach t in array read_delete_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('create policy %I on public.%I for select using (user_id = auth.uid())', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for delete using (user_id = auth.uid())', t || '_delete_own', t);
  end loop;
end;
$$;

-- profiles
alter table public.profiles enable row level security;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select using (id = auth.uid());
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- user_settings
alter table public.user_settings enable row level security;
drop policy if exists user_settings_select_own on public.user_settings;
create policy user_settings_select_own on public.user_settings for select using (user_id = auth.uid());
drop policy if exists user_settings_insert_own on public.user_settings;
create policy user_settings_insert_own on public.user_settings for insert with check (user_id = auth.uid());
drop policy if exists user_settings_update_own on public.user_settings;
create policy user_settings_update_own on public.user_settings for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists user_settings_delete_own on public.user_settings;
create policy user_settings_delete_own on public.user_settings for delete using (user_id = auth.uid());

-- shared reference data: readable by everyone, written by service role only
alter table public.plant_species enable row level security;
drop policy if exists plant_species_read_all on public.plant_species;
create policy plant_species_read_all on public.plant_species for select using (true);

alter table public.achievements enable row level security;
drop policy if exists achievements_read_all on public.achievements;
create policy achievements_read_all on public.achievements for select using (true);

-- knowledge base: shared documents (user_id null) or own documents
alter table public.knowledge_documents enable row level security;
drop policy if exists knowledge_documents_select on public.knowledge_documents;
create policy knowledge_documents_select on public.knowledge_documents
  for select using (user_id is null or user_id = auth.uid());
drop policy if exists knowledge_documents_insert_own on public.knowledge_documents;
create policy knowledge_documents_insert_own on public.knowledge_documents
  for insert with check (user_id = auth.uid());
drop policy if exists knowledge_documents_delete_own on public.knowledge_documents;
create policy knowledge_documents_delete_own on public.knowledge_documents
  for delete using (user_id = auth.uid());

alter table public.knowledge_chunks enable row level security;
drop policy if exists knowledge_chunks_select on public.knowledge_chunks;
create policy knowledge_chunks_select on public.knowledge_chunks
  for select using (user_id is null or user_id = auth.uid());
drop policy if exists knowledge_chunks_delete_own on public.knowledge_chunks;
create policy knowledge_chunks_delete_own on public.knowledge_chunks
  for delete using (user_id = auth.uid());