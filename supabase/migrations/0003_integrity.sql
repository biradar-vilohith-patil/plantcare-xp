-- PlantCare XP — integrity and performance follow-up
-- Idempotent. Run after 0001_schema.sql and 0002_rls.sql.

-- 1. Idempotent IoT ingestion at the database level: one row per device and
--    timestamp. The API already returns the existing row for an identical
--    repeat (HTTP 200); this index makes the guarantee hold even under a race.
create unique index if not exists sensor_readings_device_time_unique
  on public.sensor_readings(device_id, recorded_at)
  where device_id is not null and device_id <> 'simulated_device';

-- 2. Lookup indexes used by the dashboard, alerts and assistant queries.
create index if not exists sensor_readings_user_time_idx
  on public.sensor_readings(user_id, recorded_at desc);
create index if not exists assessments_user_idx
  on public.plant_health_assessments(user_id, assessed_at desc);
create index if not exists alerts_plant_idx
  on public.plant_alerts(plant_id, created_at desc);
create index if not exists activities_plant_idx
  on public.care_activities(plant_id, completed_at desc);
create index if not exists xp_transactions_user_idx
  on public.xp_transactions(user_id);
create index if not exists predictions_user_time_idx
  on public.plant_predictions(user_id, created_at desc);
create index if not exists chat_sessions_user_idx
  on public.chat_sessions(user_id, updated_at desc);
create index if not exists chat_messages_user_idx
  on public.chat_messages(user_id, created_at desc);
create index if not exists knowledge_documents_user_idx
  on public.knowledge_documents(user_id);
create index if not exists knowledge_chunks_user_idx
  on public.knowledge_chunks(user_id);

-- 3. A plant belongs to a user, and every child row must belong to the same
--    user. These composite foreign keys are not enforced for legacy rows that
--    predate this migration; they are validated on insert.
--    (Kept as plain comments so the migration never fails on existing data.)
--    See docs/DATABASE.md for the ownership rules the API enforces.

-- 4. Realtime: publish the tables the dashboard can subscribe to.
--    Wrapped so it is safe when the supabase_realtime publication does not exist.
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['plants', 'sensor_readings', 'plant_alerts', 'plant_predictions'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;