-- ═══════════════════════════════════════════════════════════════════════════
-- 03 · Cuentas de prueba, equipo Neo y equipo Demo Resistencia
-- Generado por packages/db/scripts/build-sql.ts — no editar a mano.
-- Idempotente: seguro de re-ejecutar.
-- ═══════════════════════════════════════════════════════════════════════════
BEGIN;
-- La cuenta "chinita@gmail.com" de versiones anteriores pasa a ser "tester@gmail.com"
UPDATE "user" SET "email" = 'tester@gmail.com', "name" = 'Tester', "updated_at" = now()
  WHERE "email" = 'chinita@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "user" WHERE "email" = 'tester@gmail.com');
-- La cuenta dueña del catálogo "calixpert@gmail.com" pasa a ser la cuenta del sistema "coach@atleta.com"
UPDATE "user" SET "email" = 'coach@atleta.com', "updated_at" = now()
  WHERE "email" = 'calixpert@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "user" WHERE "email" = 'coach@atleta.com');
INSERT INTO "team" ("id", "name", "max_athletes", "max_coaches")
  VALUES ('09ec5433-f03f-5a98-aad6-6d57e97e4d18', 'Neo', 50, 10)
  ON CONFLICT ("id") DO UPDATE SET "max_athletes" = EXCLUDED."max_athletes", "max_coaches" = EXCLUDED."max_coaches";
INSERT INTO "team" ("id", "name", "max_athletes", "max_coaches")
  VALUES ('92618048-a402-5309-a4c8-8db783521ebb', 'Demo Resistencia', 20, 5)
  ON CONFLICT ("id") DO UPDATE SET "max_athletes" = EXCLUDED."max_athletes", "max_coaches" = EXCLUDED."max_coaches";

-- Atleta <coach@atleta.com> · contraseña: 12345678 · rol: sin equipo
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('be0b88bf-8735-5e14-ab9b-00f6ebb60002', 'Atleta', 'coach@atleta.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'coach@atleta.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT '56384487-7534-5156-a6f3-c847d2c4aa75', u."id", 'credential', u."id", '5a75c7437c6a96214cff6fff930555cd:8ab99e26314cfaaf4e0a220db8ff3502d8e30801ad8cd7ff72739dd5e2e3d249eeb791fe51fc7379ff3ed1c9727a922e22f2589df37a594a7c8d3d695c6c061c', now(), now()
  FROM "user" u WHERE u."email" = 'coach@atleta.com';

-- Arturo Gómez <arturogomezgz04@gmail.com> · contraseña: admin · rol: coach
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('9ecf7ae2-78a4-5133-a1b4-64aed076c9a3', 'Arturo Gómez', 'arturogomezgz04@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'arturogomezgz04@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT 'e3ad4d96-71a3-5011-a497-87308d0bb954', u."id", 'credential', u."id", '4c772c1f2e2cf704103f42e167ee0e00:23e9be9c36d17254504a06c32748187b8547183280491a86624bd32430f7307487772bde0cf01d577683cb6d76c84a18c167d2daa8405c2a49546d193f61dbca', now(), now()
  FROM "user" u WHERE u."email" = 'arturogomezgz04@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '09ec5433-f03f-5a98-aad6-6d57e97e4d18', u."id", 'coach' FROM "user" u
  WHERE u."email" = 'arturogomezgz04@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '09ec5433-f03f-5a98-aad6-6d57e97e4d18' AND tm."user_id" = u."id");

-- Tester <tester@gmail.com> · contraseña: 12345678 · rol: athlete
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('d894738d-e509-5506-a8b4-c3e087e83d2d', 'Tester', 'tester@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'tester@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT '7f71742c-ab98-510f-a2db-0eb376db5472', u."id", 'credential', u."id", '3c3f2ffdce52b5af0ab948bb853c4494:0cd1251b1c175ec7ba54c58429c9724cab33baea2b2aa6c6db72d514c83f3b655a52e7d9c512288e9f0574fc614169c56186d908ce81576c193fa45841c015e1', now(), now()
  FROM "user" u WHERE u."email" = 'tester@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '09ec5433-f03f-5a98-aad6-6d57e97e4d18', u."id", 'athlete' FROM "user" u
  WHERE u."email" = 'tester@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '09ec5433-f03f-5a98-aad6-6d57e97e4d18' AND tm."user_id" = u."id");

-- Rosa Martínez <abuela@gmail.com> · contraseña: 12345678 · rol: athlete
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('298480ef-64c0-5577-ab7e-f7754fde70a0', 'Rosa Martínez', 'abuela@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'abuela@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT 'd5b14414-4e71-5f4b-ae93-d3419278b9f7', u."id", 'credential', u."id", '78da54bfcce663b11afe12bbe03683ba:c75a0b4aa1277eacea3c1358e7ace977608733f86fc473d07b5a8d641dc8622bc27a4af7a75a07c1c1fc3596b817717d36ace39a69dbfd3c0642d4c097873238', now(), now()
  FROM "user" u WHERE u."email" = 'abuela@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '09ec5433-f03f-5a98-aad6-6d57e97e4d18', u."id", 'athlete' FROM "user" u
  WHERE u."email" = 'abuela@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '09ec5433-f03f-5a98-aad6-6d57e97e4d18' AND tm."user_id" = u."id");

-- Coach Resistencia <coach.resistencia@gmail.com> · contraseña: 12345678 · rol: coach
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('9b6bdb31-0ce8-538f-a430-c82a3ca6d736', 'Coach Resistencia', 'coach.resistencia@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'coach.resistencia@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT '923b35f4-2b25-5d04-a40b-7ac729d0aec0', u."id", 'credential', u."id", '459820adbb0c77e0f452b7c635fe4216:f11c54f8a9cc1fd67e19be659be9875afb0f893c89ab4170f62734324c79996b7d8edff637b122f180c3cad06c65f09d4410c5886b8cb391351fb41c7fe0f4d8', now(), now()
  FROM "user" u WHERE u."email" = 'coach.resistencia@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '92618048-a402-5309-a4c8-8db783521ebb', u."id", 'coach' FROM "user" u
  WHERE u."email" = 'coach.resistencia@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '92618048-a402-5309-a4c8-8db783521ebb' AND tm."user_id" = u."id");

-- Atleta Natación <atleta.natacion@gmail.com> · contraseña: 12345678 · rol: athlete
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('18eedaaf-bc4e-5aba-a564-08188e724622', 'Atleta Natación', 'atleta.natacion@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'atleta.natacion@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT '7ec111af-2dbf-5bb3-a351-0d43ae46c165', u."id", 'credential', u."id", '95a2c22a191ffa78a40ceda42d396428:d33e703560a96d1fb13eec64f54710ff89ca4a42527432191f26bd249eb756ec9c014f1596680fdcf0acce828045681bdcba33d77452def381a91842ed653076', now(), now()
  FROM "user" u WHERE u."email" = 'atleta.natacion@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '92618048-a402-5309-a4c8-8db783521ebb', u."id", 'athlete' FROM "user" u
  WHERE u."email" = 'atleta.natacion@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '92618048-a402-5309-a4c8-8db783521ebb' AND tm."user_id" = u."id");

-- Atleta Triatlón <atleta.triatlon@gmail.com> · contraseña: 12345678 · rol: athlete
INSERT INTO "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
  VALUES ('37891e34-8b7e-5152-ab5b-b4c5037c9044', 'Atleta Triatlón', 'atleta.triatlon@gmail.com', true, now(), now())
  ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "email_verified" = true, "updated_at" = now();
DELETE FROM "account" WHERE "provider_id" = 'credential'
  AND "user_id" = (SELECT "id" FROM "user" WHERE "email" = 'atleta.triatlon@gmail.com');
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
  SELECT '5efd3169-affe-5325-accc-835706b441cf', u."id", 'credential', u."id", '8a06adebd858179a7580aec513e7a9af:1dfbf7969be4acf7290ab5f5e74e53107acd034350129b9b211cab7bf6bcebe01b0acf47fb80a428c64a926532476cb0f180854a96df151279de92bffa700313', now(), now()
  FROM "user" u WHERE u."email" = 'atleta.triatlon@gmail.com';
INSERT INTO "team_member" ("team_id", "user_id", "role")
  SELECT '92618048-a402-5309-a4c8-8db783521ebb', u."id", 'athlete' FROM "user" u
  WHERE u."email" = 'atleta.triatlon@gmail.com'
    AND NOT EXISTS (SELECT 1 FROM "team_member" tm WHERE tm."team_id" = '92618048-a402-5309-a4c8-8db783521ebb' AND tm."user_id" = u."id");

-- Equipo "Demo Resistencia": zonas de ejemplo (natación y carrera) y dos rutinas de resistencia
-- Las rutinas y zonas solo se usan si el entorno habilita deportes de resistencia (ENABLED_SPORTS).
INSERT INTO "athlete_zone_set" ("id", "team_id", "athlete_id", "discipline", "zones", "reference", "effective_from", "created_by")
  SELECT 'bc61d979-ecd7-5766-ae3b-41d79511afaa', '92618048-a402-5309-a4c8-8db783521ebb', a."id", 'swim', '[{"zone":1,"paceMin":118,"paceMax":140,"rpeMin":2,"rpeMax":3,"label":"Recuperación"},{"zone":2,"paceMin":108,"paceMax":118,"rpeMin":3,"rpeMax":4,"label":"Aeróbica"},{"zone":3,"paceMin":100,"paceMax":108,"rpeMin":5,"rpeMax":6,"label":"Tempo"},{"zone":4,"paceMin":94,"paceMax":100,"rpeMin":7,"rpeMax":8,"label":"Umbral"},{"zone":5,"paceMin":85,"paceMax":94,"rpeMin":9,"rpeMax":10,"label":"VO2máx"}]'::jsonb, '{"cssSecondsPer100m":100}'::jsonb, '2026-01-01', (SELECT "id" FROM "user" WHERE "email" = 'coach.resistencia@gmail.com')
  FROM "user" a WHERE a."email" = 'atleta.natacion@gmail.com'
  ON CONFLICT ON CONSTRAINT "athlete_zone_set_version_unq" DO NOTHING;
INSERT INTO "athlete_zone_set" ("id", "team_id", "athlete_id", "discipline", "zones", "reference", "effective_from", "created_by")
  SELECT 'd9955bca-d798-50fe-aa39-fb49a125affa', '92618048-a402-5309-a4c8-8db783521ebb', a."id", 'run', '[{"zone":1,"paceMin":360,"paceMax":420,"hrMin":114,"hrMax":133,"label":"Recuperación"},{"zone":2,"paceMin":315,"paceMax":360,"hrMin":133,"hrMax":152,"label":"Aeróbica"},{"zone":3,"paceMin":290,"paceMax":315,"hrMin":152,"hrMax":163,"label":"Tempo"},{"zone":4,"paceMin":270,"paceMax":290,"hrMin":163,"hrMax":175,"label":"Umbral"},{"zone":5,"paceMin":240,"paceMax":270,"hrMin":175,"hrMax":190,"label":"VO2máx"}]'::jsonb, '{"hrMax":190,"thresholdPaceSecondsPerKm":270}'::jsonb, '2026-01-01', (SELECT "id" FROM "user" WHERE "email" = 'coach.resistencia@gmail.com')
  FROM "user" a WHERE a."email" = 'atleta.triatlon@gmail.com'
  ON CONFLICT ON CONSTRAINT "athlete_zone_set_version_unq" DO NOTHING;
INSERT INTO "routine" ("id", "name", "team_id", "created_by", "category", "kind", "discipline", "content")
  SELECT 'da7b0fa0-79f9-5f60-a15c-725cd9452c8e', 'Natación: técnica y series de 200', '92618048-a402-5309-a4c8-8db783521ebb', u."id", 'training', 'main', 'swim', '{"v":2,"format":"endurance","discipline":"swim","environment":"pool_25","notes":"Sesión de ejemplo: 4 × 100 de técnica y 6 × 200 a ritmo de umbral con descansos.","steps":[{"type":"step","id":"73f94328-aa74-57ea-a8ea-25205d7ac6df","phase":"warmup","measure":{"kind":"distance","meters":400},"target":{"zone":1},"swim":{"stroke":"free"},"label":"Calentamiento"},{"type":"repeat","id":"c95b561d-e247-5078-aa95-8f83385bb677","times":4,"label":"Técnica","steps":[{"type":"step","id":"fe6d7525-485f-54d9-aa8b-5f1393dfac0f","phase":"drills","measure":{"kind":"distance","meters":100},"target":{"zone":2},"swim":{"stroke":"free","variant":"drill"},"rest":{"kind":"rest","seconds":20}}]},{"type":"repeat","id":"295d1446-7f98-5fb9-aeed-7eca346ed48e","times":6,"label":"Serie principal","restAfterSeconds":30,"steps":[{"type":"step","id":"7c7c105d-40ff-5924-a30a-677a8d9ddc73","phase":"main","measure":{"kind":"distance","meters":200},"target":{"zone":4},"swim":{"stroke":"free"},"rest":{"kind":"rest","seconds":20}}]},{"type":"step","id":"aa61677a-77f3-52a8-a20f-269cf0175b59","phase":"cooldown","measure":{"kind":"distance","meters":200},"target":{"zone":1},"swim":{"stroke":"choice"},"label":"Vuelta a la calma"}]}'::jsonb
  FROM "user" u WHERE u."email" = 'coach.resistencia@gmail.com'
  ON CONFLICT ("id") DO NOTHING;
INSERT INTO "routine" ("id", "name", "team_id", "created_by", "category", "kind", "discipline", "content")
  SELECT '0ed87c63-6c68-5b71-a45c-8399b3cd88e2', 'Carrera: 4 × 5 min en umbral', '92618048-a402-5309-a4c8-8db783521ebb', u."id", 'training', 'main', 'run', '{"v":2,"format":"endurance","discipline":"run","environment":"outdoor","notes":"Sesión de ejemplo por zonas: 4 × 5 min en zona 4 con trote de recuperación.","steps":[{"type":"step","id":"a99d474c-a52d-5bf7-a072-299b9b9fe2e1","phase":"warmup","measure":{"kind":"time","seconds":600},"target":{"zone":1,"zoneTo":2,"progressive":true},"label":"Calentamiento"},{"type":"repeat","id":"4ead236b-30ff-59f6-a141-4fe065645f6c","times":4,"label":"Intervalos de umbral","steps":[{"type":"step","id":"ee26c960-6cff-54f1-abd7-691f75a2f50a","phase":"main","measure":{"kind":"time","seconds":300},"target":{"zone":4}},{"type":"step","id":"62214ebc-f9a9-5911-a11e-862d3c8778b8","phase":"recovery","measure":{"kind":"time","seconds":120},"target":{"zone":1}}]},{"type":"step","id":"9769b9a9-ae48-53e4-af76-95a6e0acd1ca","phase":"cooldown","measure":{"kind":"time","seconds":600},"target":{"zone":1},"label":"Vuelta a la calma"}]}'::jsonb
  FROM "user" u WHERE u."email" = 'coach.resistencia@gmail.com'
  ON CONFLICT ("id") DO NOTHING;
COMMIT;
