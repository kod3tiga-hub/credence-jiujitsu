import { Fragment } from "react";
import { bookingRulesFor } from "@/services/bookings/memberBookingService";
import { PageTitle } from "@/components/portal/PortalUI";

/**
 * Booking Information (phone): the booking rules the system enforces, in the words
 * `bookingRulesFor()` gives the Book page - never a rule the app does not check.
 */
export default function BookingInfo() {
  const rules = bookingRulesFor(false);
  return (
    <div className="flex flex-col gap-5">
      <PageTitle desktop={false}>Booking Information</PageTitle>
      <div className="flex flex-col gap-3.5 border-t border-portal-line px-0.5 pt-4">
        {rules.map((r, i) => (
          <Fragment key={r}>
            {i > 0 && <div className="h-px bg-portal-line" />}
            <div className="flex items-start gap-3">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded bg-portal-line text-[15px] font-bold text-portal-sage">{i + 1}</span>
              <p className="m-0 text-[16px] leading-[1.5] text-white">{r}</p>
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
