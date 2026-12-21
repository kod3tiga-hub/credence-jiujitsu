-- A booking follows its session's coach, time and Gi/No-Gi until it starts, but keeps its own
-- class_id, and the package / age rules were checked against the old class. So changing the class of a
-- booked session is refused, in every path that writes it:
--
-- 1. save_session_override (This Week: a class chip on a card, and the This Week Edit form) - one date of a
--   weekly session. Also refused on a special class / takeover: it always keeps its weekly slot's class.
-- 2. save_schedule_moves (Every Week: a class chip staged with the moves) - the weekly slot, while it has an
--   upcoming live booking (the rule the slot delete cancels with). Moves take an optional class_id.
-- 3. A one-time class's own row (saveOneTimeClass writes the table directly) - a trigger.
--
-- The sentences are mirrored in the client (`classChangeBookedMessage`, `slotClassChangeBookedMessage`,
-- `CLASS_ON_SPECIAL` in src/components/admin/schedule/chipDrop.ts).

-- "1 member" / "5 members".
CREATE OR REPLACE FUNCTION public.count_words(p_count integer, p_word text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_count || ' ' || p_word || CASE WHEN p_count = 1 THEN '' ELSE 's' END;
$$;

-- 1. This Week

CREATE OR REPLACE FUNCTION public.save_session_override(
  p_dates date[], p_session jsonb, p_schedule_id uuid DEFAULT NULL::uuid,
  p_added_override_id uuid DEFAULT NULL::uuid, p_replace jsonb DEFAULT '[]'::jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_class     uuid    := nullif(p_session->>'class_id', '')::uuid;
  v_coach_ids uuid[]  := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_session->'coach_ids', '[]'::jsonb))::uuid);
  v_start     time    := nullif(p_session->>'start_time', '')::time;
  v_end       time    := nullif(p_session->>'end_time', '')::time;
  v_room      text    := nullif(btrim(coalesce(p_session->>'room', '')), '');
  v_cancelled boolean := coalesce((p_session->>'is_cancelled')::boolean, false);
  v_format    text    := nullif(p_session->>'training_format', '');
  v_item      jsonb;
  v_date      date;
  v_existing  uuid;
  v_current   uuid;
  v_booked    int;
  v_i         int;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'schedule_overrides') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering the schedule, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_dates IS NULL OR array_length(p_dates, 1) IS NULL THEN
    RAISE EXCEPTION 'No date to save.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'Please select a class.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_start IS NULL OR v_end IS NULL OR v_end <= v_start THEN
    RAISE EXCEPTION 'The end time must be later than the start time.' USING ERRCODE = 'check_violation';
  END IF;

  -- a date's class changes only while nobody is booked on it (a cancellation is not a
  -- class change: it cancels the bookings, and asks first).
  IF p_schedule_id IS NOT NULL AND NOT v_cancelled THEN
    FOREACH v_date IN ARRAY p_dates LOOP
      SELECT coalesce(o.class_id, cs.class_id) INTO v_current
        FROM public.class_schedule cs
        LEFT JOIN LATERAL (
          SELECT ov.class_id FROM public.schedule_overrides ov
           WHERE ov.schedule_id = cs.id AND ov.override_date = v_date
           ORDER BY ov.created_at DESC LIMIT 1
        ) o ON true
       WHERE cs.id = p_schedule_id;
      CONTINUE WHEN v_current IS NOT DISTINCT FROM v_class;
      IF EXISTS (SELECT 1 FROM public.special_classes WHERE schedule_id = p_schedule_id AND session_date = v_date) THEN
        RAISE EXCEPTION 'This is a special class. Edit it to change the class.' USING ERRCODE = 'check_violation';
      END IF;
      v_booked := public.count_cancellable_session_bookings(p_schedule_id, ARRAY[v_date]);
      IF v_booked > 0 THEN
        RAISE EXCEPTION '% booked this session. Cancel this date or pick another session.', public.count_words(v_booked, 'member')
          USING ERRCODE = 'check_violation';
      END IF;
    END LOOP;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(p_replace, '[]'::jsonb)) LOOP
    IF nullif(v_item->>'override_id', '') IS NOT NULL THEN
      UPDATE public.schedule_overrides
         SET override_type = 'cancelled', is_cancelled = true
       WHERE id = (v_item->>'override_id')::uuid;
    ELSE
      INSERT INTO public.schedule_overrides
        (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
         room, is_cancelled, training_format, override_type)
      SELECT cs.id, (v_item->>'date')::date, cs.class_id, cs.coach_id, coalesce(cs.extra_coach_ids, '{}'),
             cs.start_time, cs.end_time, cs.room, true, cs.training_format, 'cancelled'
        FROM public.class_schedule cs
       WHERE cs.id = (v_item->>'schedule_id')::uuid;
    END IF;
  END LOOP;

  IF p_schedule_id IS NOT NULL THEN
    FOREACH v_date IN ARRAY p_dates LOOP
      SELECT id INTO v_existing
        FROM public.schedule_overrides
       WHERE schedule_id = p_schedule_id AND override_date = v_date
       LIMIT 1;
      IF FOUND THEN
        UPDATE public.schedule_overrides
           SET class_id = v_class, coach_id = v_coach_ids[1],
               extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
               start_time = v_start, end_time = v_end, room = v_room,
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'modified'
         WHERE id = v_existing;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type)
        VALUES
          (p_schedule_id, v_date, v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'modified');
      END IF;
    END LOOP;

  ELSIF p_added_override_id IS NOT NULL THEN
    FOR v_i IN 1 .. array_length(p_dates, 1) LOOP
      IF v_i = 1 THEN
        UPDATE public.schedule_overrides
           SET override_date = p_dates[1], class_id = v_class, coach_id = v_coach_ids[1],
               extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
               start_time = v_start, end_time = v_end, room = v_room,
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'added'
         WHERE id = p_added_override_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'The class being edited no longer exists.' USING ERRCODE = 'no_data_found';
        END IF;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type)
        VALUES
          (NULL, p_dates[v_i], v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'added');
      END IF;
    END LOOP;

  ELSE
    INSERT INTO public.class_schedule
      (class_id, coach_id, extra_coach_ids, specific_date, day_of_week, start_time, end_time,
       room, is_cancelled, is_recurring, training_format)
    VALUES
      (v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), p_dates[1], extract(dow FROM p_dates[1])::int,
       v_start, v_end, v_room, v_cancelled, false, v_format);
  END IF;
END;
$$;

-- 2. Every Week

CREATE OR REPLACE FUNCTION public.save_schedule_moves(p_moves jsonb, p_delete_ids uuid[] DEFAULT '{}'::uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_move    jsonb;
  v_rows    integer;
  v_expect  integer;
  v_coaches uuid[];
  v_class   uuid;
  v_booked  integer;
BEGIN
  FOR v_move IN SELECT * FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb)) LOOP
    -- `coach_ids` is optional: present = the slot's coaches become exactly these (first = primary).
    v_coaches := CASE WHEN v_move ? 'coach_ids'
                      THEN ARRAY(SELECT t.value::uuid
                                   FROM jsonb_array_elements_text(v_move->'coach_ids') WITH ORDINALITY AS t(value, n)
                                  ORDER BY t.n)
                 END;
    -- `class_id` is optional too: refused while the slot has an upcoming live booking.
    v_class := CASE WHEN v_move ? 'class_id' THEN nullif(v_move->>'class_id', '')::uuid END;
    IF v_move ? 'class_id' AND EXISTS (
      SELECT 1 FROM public.class_schedule
       WHERE id = (v_move->>'id')::uuid AND class_id IS DISTINCT FROM v_class
    ) THEN
      IF v_class IS NULL THEN
        RAISE EXCEPTION 'Please select a class.' USING ERRCODE = 'check_violation';
      END IF;
      -- The counting function is SECURITY DEFINER: under this INVOKER function a moderator sees no bookings.
      v_booked := public.count_cancellable_schedule_bookings(ARRAY[(v_move->>'id')::uuid]);
      IF v_booked > 0 THEN
        RAISE EXCEPTION '% on this slot. Cancel them or add the class in another slot.', public.count_words(v_booked, 'upcoming booking')
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    UPDATE public.class_schedule
       SET day_of_week     = (v_move->>'day_of_week')::integer,
           start_time      = (v_move->>'start_time')::time,
           end_time        = (v_move->>'end_time')::time,
           coach_id        = CASE WHEN v_coaches IS NULL THEN coach_id ELSE v_coaches[1] END,
           extra_coach_ids = CASE WHEN v_coaches IS NULL THEN extra_coach_ids ELSE coalesce(v_coaches[2:], '{}') END,
           class_id        = CASE WHEN v_move ? 'class_id' THEN v_class ELSE class_id END
     WHERE id = (v_move->>'id')::uuid;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'Schedule slot % could not be updated', v_move->>'id' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT count(DISTINCT id) INTO v_expect FROM unnest(COALESCE(p_delete_ids, '{}')) AS id;
  IF v_expect > 0 THEN
    DELETE FROM public.class_schedule WHERE id = ANY (p_delete_ids);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expect THEN
      RAISE EXCEPTION 'Only % of % replaced slots could be deleted', v_rows, v_expect USING ERRCODE = '42501';
    END IF;
  END IF;
END;
$$;

-- 3. A one-time class's own row

-- A special class's own session is guarded by save_special_class (its own sentence); a plain one-time
-- class is written straight to the table (saveOneTimeClass), so the rule sits on the row.
CREATE OR REPLACE FUNCTION public.fn_guard_one_time_class_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_booked int;
BEGIN
  IF NEW.is_cancelled OR EXISTS (SELECT 1 FROM public.special_classes WHERE schedule_id = OLD.id) THEN
    RETURN NEW;
  END IF;
  v_booked := public.count_cancellable_session_bookings(OLD.id, ARRAY[OLD.specific_date]);
  IF v_booked > 0 THEN
    RAISE EXCEPTION '% booked this session. Cancel this date or pick another session.', public.count_words(v_booked, 'member')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_guard_one_time_class_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_one_time_class_change ON public.class_schedule;
CREATE TRIGGER trg_guard_one_time_class_change
  BEFORE UPDATE OF class_id ON public.class_schedule
  FOR EACH ROW
  WHEN (OLD.specific_date IS NOT NULL AND OLD.class_id IS DISTINCT FROM NEW.class_id)
  EXECUTE FUNCTION public.fn_guard_one_time_class_change();
