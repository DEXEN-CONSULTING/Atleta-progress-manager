-- Sesiones compartidas heredadas (antes del 2026-12-07 una asignación a varios atletas creaba una sola
-- training_session con varios athlete_session). Cada atleta extra pasa a su propia sesión: copia de la
-- sesión, de sus ejercicios y de sus series objetivo; sus registros (set_record), ejercicios cancelados y
-- RM obtenidos en esa sesión se reapuntan a la copia. El primer atleta (por id) se queda en la original.
-- Al final, un índice único impide volver a tener dos atletas en una sesión.
DO $$
DECLARE
  a RECORD;
  new_sid uuid;
BEGIN
  CREATE TEMP TABLE _split_ex (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _split_tg (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _split_sessions (id uuid PRIMARY KEY) ON COMMIT DROP;
  FOR a IN
    SELECT ats.id AS as_id, ats.athlete_id, ats.session_id
    FROM "athlete_session" ats
    WHERE ats.id NOT IN (SELECT DISTINCT ON (session_id) id FROM "athlete_session" ORDER BY session_id, id)
    ORDER BY ats.session_id, ats.id
  LOOP
    new_sid := gen_random_uuid();
    INSERT INTO _split_sessions (id) VALUES (new_sid), (a.session_id) ON CONFLICT DO NOTHING;
    INSERT INTO "training_session" (id, routine_id, team_id, started_by, started_at, scheduled_date, kind, discipline, position, scheduled_time, status, content, plan_assignment_id, plan_workout_id)
      SELECT new_sid, routine_id, team_id, started_by, started_at, scheduled_date, kind, discipline, position, scheduled_time, status, content, plan_assignment_id, plan_workout_id
      FROM "training_session" WHERE id = a.session_id;

    DELETE FROM _split_ex;
    DELETE FROM _split_tg;
    INSERT INTO _split_ex (old_id, new_id) SELECT id, gen_random_uuid() FROM "session_exercise" WHERE session_id = a.session_id;
    INSERT INTO "session_exercise" (id, session_id, exercise_id, "order")
      SELECT m.new_id, new_sid, se.exercise_id, se."order" FROM "session_exercise" se JOIN _split_ex m ON m.old_id = se.id;
    INSERT INTO _split_tg (old_id, new_id)
      SELECT t.id, gen_random_uuid() FROM "session_set_target" t JOIN _split_ex m ON m.old_id = t.session_exercise_id;
    INSERT INTO "session_set_target" (id, session_exercise_id, set_number, set_type, target_reps, target_duration_seconds, target_percent)
      SELECT tm.new_id, em.new_id, t.set_number, t.set_type, t.target_reps, t.target_duration_seconds, t.target_percent
      FROM "session_set_target" t JOIN _split_tg tm ON tm.old_id = t.id JOIN _split_ex em ON em.old_id = t.session_exercise_id;

    UPDATE "athlete_session" SET session_id = new_sid WHERE id = a.as_id;
    UPDATE "set_record" r SET session_exercise_id = m.new_id FROM _split_ex m WHERE r.athlete_session_id = a.as_id AND r.session_exercise_id = m.old_id;
    UPDATE "set_record" r SET session_set_target_id = m.new_id FROM _split_tg m WHERE r.athlete_session_id = a.as_id AND r.session_set_target_id = m.old_id;
    UPDATE "athlete_session_exercise_cancelled" c SET session_exercise_id = m.new_id FROM _split_ex m WHERE c.athlete_session_id = a.as_id AND c.session_exercise_id = m.old_id;
    UPDATE "athlete_exercise_rm" SET session_id = new_sid WHERE session_id = a.session_id AND athlete_id = a.athlete_id;
  END LOOP;

  -- La sesión compartida seguía abierta mientras algún atleta no terminaba; ya separada, cada sesión sigue
  -- el estado de su único atleta (igual que completeMySession / skipMyStep con un atleta).
  UPDATE "training_session" s
    SET status = CASE WHEN ats.status = 'completed' THEN 'completed'::session_status ELSE 'cancelled'::session_status END
    FROM "athlete_session" ats
    WHERE ats.session_id = s.id
      AND s.id IN (SELECT id FROM _split_sessions)
      AND s.status IN ('active', 'scheduled')
      AND ats.status IN ('completed', 'cancelled');
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "athlete_session_session_unique" ON "athlete_session" USING btree ("session_id");
