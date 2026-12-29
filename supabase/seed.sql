-- PlantCare XP — seed reference data (species ranges, achievements, starter knowledge documents)
-- Safe to re-run: every insert is idempotent.

insert into public.plant_species
  (species, common_name, min_soil_moisture, max_soil_moisture, min_temperature, max_temperature,
   min_humidity, max_humidity, min_light, max_light, notes)
values
  ('Ficus lyrata', 'Fiddle leaf fig', 30, 60, 18, 27, 40, 65, 800, 12000, 'Bright filtered light, stable position, no cold draughts.'),
  ('Ocimum basilicum', 'Basil', 35, 65, 18, 30, 40, 70, 1000, 20000, 'Thirsty herb; needs strong light.'),
  ('Aloe vera', 'Aloe', 10, 35, 15, 32, 30, 50, 1000, 25000, 'Gritty mix, full sun, water sparingly.'),
  ('Chlorophytum comosum', 'Spider plant', 30, 60, 15, 28, 40, 65, 300, 8000, 'Bright indirect light; sensitive to fluoride in tap water.'),
  ('Monstera deliciosa', 'Monstera', 30, 60, 18, 29, 50, 70, 400, 8000, 'Let the top 3 cm dry before watering; bright indirect light.'),
  ('Dracaena trifasciata', 'Snake plant', 15, 40, 18, 32, 30, 50, 200, 10000, 'Tolerates drought; keep soil on the dry side.'),
  ('Spathiphyllum wallisii', 'Peace lily', 40, 70, 18, 27, 50, 75, 200, 3000, 'Droops when dry; avoid direct sun.'),
  ('Epipremnum aureum', 'Pothos', 25, 55, 18, 30, 40, 65, 200, 6000, 'Adaptable; water when the top layer is dry.')
on conflict (species) do nothing;

insert into public.achievements (name, description, xp_requirement, criteria, icon, sort_order)
values
  ('First Sprout', 'Add your first plant to the garden.', 0, 'plants:1', 'sprout', 1),
  ('First Watering', 'Log a watering activity.', 0, 'activities:1', 'droplet', 2),
  ('Century Club', 'Earn 100 XP through logged care.', 100, 'xp:100', 'star', 3),
  ('Three in Bloom', 'Keep three plants in the healthy band at once.', 0, 'healthy:3', 'flower', 4),
  ('Watering Rhythm', 'Log five watering activities.', 0, 'watering:5', 'waves', 5),
  ('Steady Hands', 'Record care on three days in a row.', 0, 'streak:3', 'flame', 6),
  ('Alert Keeper', 'Have five plant alerts raised and tracked.', 0, 'alerts:5', 'shield', 7),
  ('Garden Keeper', 'Reach 300 XP across your collection.', 300, 'xp:300', 'trophy', 8)
on conflict (name) do nothing;

-- Starter knowledge documents. Chunks and embeddings are created by
-- `python backend/scripts/ingest_knowledge.py` once an embeddings provider is configured.
insert into public.knowledge_documents (id, user_id, title, source_url, species, license_note, content)
values
  ('00000000-0000-4000-8000-000000000001', null, 'Watering indoor plants', '', null,
   'Original text written for PlantCare XP (MIT).',
   $doc$Watering indoor plants. Check soil moisture before watering rather than following a fixed schedule. For most houseplants, let the top three to five centimetres of substrate dry before watering again, then water thoroughly until it drains from the base and empty the saucer. Overwatering shows as yellowing lower leaves, wilting while the soil is still wet, and mushy stems. Underwatering shows as drooping leaves that recover after watering, crisp brown leaf edges, and a container that feels very light. Water in the morning where possible and use room-temperature water. Plants in low light use water more slowly, so their soil stays wet for longer. Species such as Aloe vera and Dracaena trifasciata prefer a drier substrate (10 to 40 percent soil moisture) while Spathiphyllum wallisii and Ocimum basilicum prefer a consistently moist substrate (35 to 70 percent).$doc$),
  ('00000000-0000-4000-8000-000000000002', null, 'Light levels and light intensity', '', null,
   'Original text written for PlantCare XP (MIT).',
   $doc$Light levels and light intensity. Light intensity is measured in lux. Low light is roughly 200 to 500 lux, medium indirect light 400 to 2000 lux, bright indirect light 2000 to 10000 lux, and direct sun above 10000 lux. Most foliage houseplants thrive between 400 and 8000 lux. When a plant receives too little light, new growth becomes stretched with long internodes and smaller, paler leaves, and variegated leaves may lose their pattern. Too much direct sun causes bleached patches and brown scorched leaves. Move plants gradually when changing light exposure so they can acclimate. In winter, light levels indoors can drop by half, so a plant that was fine near a window in summer may need a brighter position.$doc$),
  ('00000000-0000-4000-8000-000000000003', null, 'Temperature and humidity for houseplants', '', null,
   'Original text written for PlantCare XP (MIT).',
   $doc$Temperature and humidity for houseplants. Most indoor plants grow best between 18 and 27 degrees Celsius. Above 30 degrees Celsius many species show heat stress: wilting during the day, leaf edges curling and accelerated soil drying. Below 10 degrees Celsius growth stops and cold damage can follow. Keep plants away from cold draughts, radiators and heating vents. Relative humidity between 40 and 70 percent suits most foliage plants; humidity below 35 percent often causes brown leaf tips, especially on Chlorophytum comosum and Spathiphyllum wallisii. Grouping plants together or using a humidity tray raises local humidity around them. Airflow matters as well: stale, humid air with poor circulation encourages fungal leaf spots.$doc$),
  ('00000000-0000-4000-8000-000000000004', null, 'Monstera deliciosa care', '', 'Monstera deliciosa',
   'Original text written for PlantCare XP (MIT).',
   $doc$Monstera deliciosa care. Monstera deliciosa prefers bright, indirect light of roughly 400 to 8000 lux and should be kept out of harsh midday sun. Its soil should sit between 30 and 60 percent moisture: let the top three centimetres dry before watering, then water until drainage runs out. Keep temperatures between 18 and 29 degrees Celsius and humidity between 50 and 70 percent. Provide a moss pole or support for climbing; aerial roots can be guided onto it. Yellow leaves that appear in the lower canopy after a wet period usually indicate overwatering, while leaves with crisp brown edges often indicate low humidity or inconsistent watering. Dust the leaves occasionally so light is not blocked. New leaves emerge with splits only when the plant receives sufficient light.$doc$),
  ('00000000-0000-4000-8000-000000000005', null, 'Reading soil moisture sensors', '', null,
   'Original text written for PlantCare XP (MIT).',
   $doc$Reading soil moisture sensors. Capacitive soil moisture probes report a relative percentage, not a laboratory value. Calibrate the probe by recording its raw reading in dry air and in water; every substrate behaves differently, so a reading of 35 percent in a gritty cactus mix is not the same as 35 percent in peat-heavy compost. Insert the probe into the middle of the root zone and avoid the container wall. Judge a plant from several readings over time rather than one sample: a single reading can be affected by recent watering or by the probe not being fully inserted. The sensor reports how wet the substrate is; it cannot tell whether a plant actually needs water, so always combine it with the plant species and visual checks.$doc$),
  ('00000000-0000-4000-8000-000000000006', null, 'Interpreting machine-learning predictions', '', null,
   'Original text written for PlantCare XP (MIT).',
   $doc$Interpreting machine-learning predictions. A machine-learning prediction in PlantCare XP is a model output, not a sensor measurement. The model was trained on a historical labelled dataset, and it recognises patterns similar to the rows it learned from. A confidence value shows how sure the classifier was of the chosen class, but high confidence does not guarantee a correct label, especially for inputs unlike the training data. Compare every prediction with the measured readings and the species ranges. If a prediction such as dry stress agrees with a low soil moisture reading, treat it as supporting evidence. If a prediction disagrees with the measurements, trust the measurements and retrain the model with more representative data.$doc$)
on conflict (id) do nothing;