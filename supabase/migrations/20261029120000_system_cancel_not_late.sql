-- A cancel the academy makes for everyone at once (Cancel this date, Delete schedule, a guardian link
-- refused) is never late. A re-booked row keeps its last cancel's columns, so without this a late
-- cancel from before a re-book would show "Late Cancel" again. These paths mark themselves with
-- credence.booking_cancel_source; this trigger clears late_cancel on their cancel. A staff or member
-- cancel sets the flag itself.

CREATE OR REPLACE FUNCTION public.fn_system_cancel_not_late()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.status = 'cancelled'
     AND OLD.status IS DISTINCT FROM 'cancelled'
     AND current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    NEW.late_cancel := false;
  END IF;
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.fn_system_cancel_not_late() IS
  'A cancel by the academy (session cancelled, schedule deleted, guardian link refused) is not late: clears the late_cancel a re-booked row kept from an earlier cancel.';

REVOKE ALL ON FUNCTION public.fn_system_cancel_not_late() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_system_cancel_not_late ON public.bookings;
CREATE TRIGGER trg_system_cancel_not_late
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.fn_system_cancel_not_late();
