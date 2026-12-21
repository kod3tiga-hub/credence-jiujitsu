import { useEffect, useState } from "react";
import { phoneFromLocalInput } from "@/lib/phoneNumber";
import {
  canUseGuardianContact, GUARDIAN_CONTACT_MISSING_PHONE, guardianPhoneLabel, isGuardianContact, type GuardianDetails,
} from "@/lib/guardianContact";

/**
 * "I'm the emergency contact": ticking copies the guardian's name
 * and number into the child's emergency contact and locks both fields; unticking puts back what
 * the fields held before the tick (or, when the box started ticked, just unlocks them).
 *
 * `start: "off"` - Add Child, the box starts unticked. `start: "match"` - the child's Personal
 * info, the box starts ticked when the saved contact already is the guardian; decided once, when
 * `ready` (the form has loaded). `scope` restarts it when the form switches to another child.
 */
export function useGuardianContact({ guardian, name, phone, setContact, start, ready = true, scope = "" }: {
  guardian: GuardianDetails | null | undefined;
  name: string;
  phone: string;
  setContact: (name: string, phone: string) => void;
  start: "off" | "match";
  ready?: boolean;
  scope?: string;
}) {
  type S = { scope: string; on: boolean | null; before: { name: string; phone: string } | null };
  const fresh = (): S => ({ scope, on: start === "off" ? false : null, before: null });
  const [state, setState] = useState<S>(fresh);
  const current = state.scope === scope ? state : fresh();
  const usable = canUseGuardianContact(guardian);

  useEffect(() => {
    if (current.on === null && ready && guardian !== undefined) {
      setState({ scope, on: isGuardianContact(name, phone, guardian), before: null });
    }
  }, [current.on, ready, guardian, name, phone, scope]);

  const ticked = !!current.on && usable;
  const toggle = () => {
    if (!usable) return;
    if (ticked) {
      if (current.before) setContact(current.before.name, current.before.phone);
      setState({ scope, on: false, before: null });
    } else {
      setState({ scope, on: true, before: { name, phone } });
      setContact(guardian!.full_name!.trim(), phoneFromLocalInput(guardian!.phone!));
    }
  };
  const reset = () => setState(fresh());
  // Hidden while the guardian's profile is still loading, so it never flashes "add your phone".
  return { ticked, usable, toggle, reset, guardian, loaded: guardian !== undefined };
}

export function GuardianContactToggle({ contact }: { contact: ReturnType<typeof useGuardianContact> }) {
  const { ticked, usable, toggle, guardian, loaded } = contact;
  if (!loaded) return null;
  const detail = usable
    ? `Use my name and number · ${guardian!.full_name!.trim()} · ${guardianPhoneLabel(guardian!.phone)}`
    : GUARDIAN_CONTACT_MISSING_PHONE;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={ticked}
      aria-disabled={!usable}
      onClick={toggle}
      className="flex min-h-[52px] w-full items-start gap-3 rounded-xl border border-portal-edge bg-portal-bg px-4 py-3 text-left"
      style={{ cursor: usable ? "pointer" : "default" }}
    >
      <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2" style={{ borderColor: ticked ? "#8db097" : "#4d4d4d", background: ticked ? "#8db097" : "transparent", opacity: usable ? 1 : 0.5 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: ticked ? 1 : 0 }} aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={usable ? "text-[15px] font-semibold text-white" : "text-[15px] font-semibold text-portal-sub"}>I’m the emergency contact</span>
        <span className="text-[13px] leading-[1.5] text-portal-sub [overflow-wrap:anywhere]">{detail}</span>
      </span>
    </button>
  );
}
