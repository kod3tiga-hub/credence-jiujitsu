import { useEffect, useMemo, useState } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useCoachAttendance, useCoachDates, useCoachSelf, useCoachTimetable, type CoachSelf } from "@/hooks/useCoachPortal";
import { divisionBelts } from "@/services/portal/memberTraining";
import { taughtThisYear } from "@/services/portal/coachTeaching";
import { addDaysYmd } from "@/lib/portalFormat";
import { birthDatePickerProps } from "@/lib/datePickerRanges";
import { todayJakartaYmd } from "@/lib/format";
import { isPhoneTakenError, PHONE_TAKEN_MESSAGE } from "@/lib/phoneNumber";
import { normalizeBelt } from "@/lib/beltUtils";
import { toast } from "@/hooks/use-toast";
import { failureText, refuseWhileOffline } from "@/lib/offline";
import { cn } from "@/lib/utils";
import { BLACK_BELT_EDGE, BLACK_BELT_RING, beltName, beltRingColor, beltWithStripes } from "@/components/portal/portalTheme";
import {
  StickyActionBar, RowChevron, BeltStrip, CountUp, DateField, DESKTOP_FIELD, PageTitle, PButton, PHONE_FIELD, PortalPhoneInput, PortalSelect, SelectField, PRIMARY_BTN, SECONDARY_BTN,
} from "@/components/portal/PortalUI";
import { PasswordDialog } from "@/components/portal/ProfileDialogs";
import { PushDeviceSetting } from "@/components/portal/SettingsPanels";
import { LogoutDialog } from "@/components/portal/MemberShell";
import { COACH_PATHS } from "@/components/portal/CoachShell";
import { INSTALL_LINE, PHONE_ICON_PATHS } from "@/lib/installApp";
import { useInstallHow } from "@/hooks/useInstallOffer";

/**
 * Coach profile.
 *
 * The authority boundary stays exact:
 *  - the coach edits their own ACCOUNT data on `users` - phone, date of birth, gender - and their
 *    password (Change Password → Update Password, current password checked);
 *  - the academy (Admin) owns the PUBLIC coach profile on `coaches` - name, title, belt,
 *    teaching-since year, bio, photo, active status. This page shows it read-only. There is no
 *    admin reset for a coach's password: a coach who forgets it uses "Forgot password?".
 */

// Male / Female only - users.gender CHECK (the studio's form).
const GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
];

const personalSchema = z.object({
  phone: z.string().max(20, "Phone number is too long").optional().or(z.literal("")),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date of birth").refine((v) => v <= todayJakartaYmd(), "Date of birth cannot be in the future").optional().or(z.literal("")),
  gender: z.enum(["male", "female"], { errorMap: () => ({ message: "Select a gender" }) }).optional().or(z.literal("")),
});

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const isBlack = (b: string | null | undefined) => !!b && normalizeBelt(b) === "black";

/** "Black Belt · 2nd Degree" or "Brown Belt · 2 Stripes" (coaches.belt_degree). */
export function coachBeltLabel(belt: string | null | undefined, degree: number | null | undefined): string {
  const d = degree ?? 0;
  if (isBlack(belt)) return d > 0 ? `Black Belt · ${ordinal(d)} Degree` : "Black Belt";
  return beltWithStripes(belt, d);
}

/** The coach's own account details. */
export function usePersonal() {
  const { user, refreshProfile } = useAuthContext();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["coach-profile", "account", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("phone, date_of_birth, gender").eq("id", user!.id).single();
      if (error) throw error;
      return data;
    },
  });
  const [form, setForm] = useState<{ phone: string; date_of_birth: string; gender: string } | null>(null);
  useEffect(() => {
    if (q.data && !form) setForm({ phone: q.data.phone || "", date_of_birth: q.data.date_of_birth || "", gender: q.data.gender || "" });
  }, [q.data, form]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: "phone" | "date_of_birth" | "gender", v: string) => { setForm((f) => (f ? { ...f, [k]: v } : f)); setSaved(false); };
  const save = async () => {
    if (!form) return;
    const parsed = personalSchema.safeParse(form);
    if (!parsed.success) return toast({ title: "Error", description: parsed.error.errors[0].message, variant: "destructive" });
    setBusy(true);
    try {
      refuseWhileOffline("change"); // nothing is sent offline; the form keeps what was typed
      // Whitelisted columns only - never the belt columns (the guard trigger would roll back the statement).
      const { data, error } = await supabase
        .from("users")
        .update({ phone: parsed.data.phone || null, date_of_birth: parsed.data.date_of_birth || null, gender: parsed.data.gender || null })
        .eq("id", user!.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("No row updated");
      setSaved(true);
      toast({ title: "Personal info saved." });
      await refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ["coach-profile", "account", user?.id] });
    } catch (e) {
      // Another account has this phone number (unique).
      const description = isPhoneTakenError(e as { code?: string; message?: string }) ? PHONE_TAKEN_MESSAGE : failureText(e, "Failed to save personal info.");
      toast({ title: "Error", description, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return { form, set, save, saved, busy, email: user?.email ?? "", isPending: q.isPending, queries: [q] };
}

function useCoachFacts(coach: CoachSelf | undefined) {
  const { user } = useAuthContext();
  const { today, from14 } = useCoachDates();
  const { mine, queries: timetableQueries } = useCoachTimetable(today, 28);
  const yearAttQ = useCoachAttendance(`${today.slice(0, 4)}-01-01`);
  const { data: yearAtt = [] } = yearAttQ;
  const { data: promotions = [] } = useQuery({
    queryKey: ["coach-profile", "promotions", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase.from("belt_promotions").select("to_belt, to_stripes, promotion_date").eq("user_id", user!.id).order("promotion_date", { ascending: true });
      return (data as { to_belt: string | null; to_stripes: number | null; promotion_date: string }[]) || [];
    },
  });
  const last14 = yearAtt.filter((a) => a.session_date >= from14);
  const onTime = last14.filter((a) => a.check_in_status === "on_time").length;
  const programs = useMemo(() => {
    const set = new Set<string>();
    mine.forEach((list) => list.forEach((s) => {
      const c = (s.category || "").toLowerCase();
      set.add(c === "kids" ? "Kids" : c === "open" ? "Open Mat" : "Adults");
    }));
    const arr = ["Adults", "Kids", "Open Mat"].filter((p) => set.has(p));
    return arr.length ? `${arr.length > 1 ? `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}` : arr[0]} programs` : "";
  }, [mine]);
  const journey = useMemo(() => {
    if (!coach?.belt_rank) return [];
    const belts = divisionBelts("adult");
    const cur = normalizeBelt(coach.belt_rank);
    const idx = Math.max(0, belts.indexOf(cur as (typeof belts)[number]));
    const yearOf = (belt: string, minStripes = 0) =>
      promotions.find((p) => p.to_belt && normalizeBelt(p.to_belt) === belt && (p.to_stripes ?? 0) >= minStripes)?.promotion_date.slice(0, 4) ?? "";
    const steps = belts.slice(0, idx + 1).map((b) => ({ name: beltName(b).replace(" Belt", ""), color: beltRingColor(b), year: yearOf(b), black: b === "black" }));
    if (isBlack(coach.belt_rank)) for (let d = 1; d <= (coach.belt_degree ?? 0); d += 1) steps.push({ name: `${ordinal(d)} Degree`, color: BLACK_BELT_RING, year: yearOf("black", d), black: true });
    return steps.map((s, i) => ({ ...s, current: i === steps.length - 1 }));
  }, [coach, promotions]);
  return {
    programs, journey,
    /** For `loadFailed()`: without them the stats read "0 classes taught". */
    queries: [timetableQueries, yearAttQ],
    stats: [
      { value: String(taughtThisYear(yearAtt, today)), label: `Classes taught in ${today.slice(0, 4)}` },
      { value: String(last14.length), label: "Last 14 days" },
      { value: last14.length ? `${Math.round((onTime / last14.length) * 100)}%` : "—", label: "On-time rate" },
    ],
    lastWeek: addDaysYmd(today, -7),
  };
}

function Cover({ coach, height, desktop, programs }: { coach: CoachSelf; height: number; desktop: boolean; programs: string }) {
  const img = coach.hero_image_url || coach.profile_image || coach.photo_url;
  const line = [programs, coach.since_year ? `Coaching since ${coach.since_year}` : ""].filter(Boolean).join(" · ");
  return (
    <div className={cn("relative overflow-hidden bg-[linear-gradient(160deg,#2a2a2a_0%,#141414_55%,#0a0a0a_100%)]", desktop ? "rounded-xl border border-portal-line" : "-mx-6 -mt-6")} style={{ height }}>
      {img && <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,10,10,0)_30%,rgba(10,10,10,.78)_75%,#0a0a0a_100%)]" />
      <div className={cn("pointer-events-none absolute flex flex-col gap-1.5", desktop ? "bottom-[22px] left-7 right-7" : "bottom-4 left-6 right-6")}>
        <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-soft">{coach.title || "Coach"}</span>
        <span data-portal-title={desktop ? undefined : ""} className={cn("font-bold leading-[1.05] text-white [text-wrap:balance]", desktop ? "text-[42px]" : "text-[34px]")}>{coach.full_name}</span>
        {line && <span className={cn("text-portal-soft", desktop ? "text-[16px]" : "text-[15px]")}>{line}</span>}
      </div>
    </div>
  );
}

/** The coach's own instructor - the last link of the lineage chain the admin keeps. */
const awardedBy = (coach: CoachSelf) => {
  const chain = Array.isArray(coach.lineage_chain) ? coach.lineage_chain : [];
  return chain.length ? chain[chain.length - 1]?.name?.trim() || "" : "";
};

function CoachBelt({ coach, desktop }: { coach: CoachSelf; desktop: boolean }) {
  return (
    <div className={cn("flex flex-col gap-2.5", !desktop && "-mt-2")}>
      <BeltStrip belt={coach.belt_rank} stripes={coach.belt_degree ?? 0} maxStripes={6} label={coachBeltLabel(coach.belt_rank, coach.belt_degree)} bleed={!desktop} />
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className={cn("font-semibold text-white", desktop ? "text-[17px]" : "text-[16px]")}>{coachBeltLabel(coach.belt_rank, coach.belt_degree)}</span>
        {awardedBy(coach) && <span className="text-[14px] text-portal-sub">By {awardedBy(coach)}</span>}
      </span>
    </div>
  );
}

function Stats({ stats, desktop }: { stats: { value: string; label: string }[]; desktop: boolean }) {
  return (
    <div className={cn("grid grid-cols-3", desktop ? "rounded-xl border border-portal-line bg-portal-card" : "border-y border-portal-edge")}>
      {stats.map((x, i) => (
        <div key={x.label} className={cn("flex flex-col gap-1", desktop ? "px-5 py-4" : "px-3 py-4")} style={{ borderLeft: i ? "1px solid #262626" : undefined }}>
          <CountUp value={x.value} className={desktop ? "text-[22px] font-semibold" : "text-[18px] font-medium leading-[1.1] text-white"} />
          <span className="text-[13px] leading-[1.3] text-portal-sub [text-wrap:balance]">{x.label}</span>
        </div>
      ))}
    </div>
  );
}

function About({ coach, desktop }: { coach: CoachSelf; desktop: boolean }) {
  const chips = coach.specializations ?? [];
  if (!coach.bio && !chips.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {coach.bio && <p className={cn("m-0 leading-[1.6] text-[#d4d4d4] [text-wrap:pretty]", desktop ? "text-[16px]" : "text-[15px]")}>{coach.bio}</p>}
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => <span key={c} className={cn("rounded-full bg-portal-line font-medium text-white", desktop ? "px-3 py-[5px] text-[14px]" : "px-2.5 py-1 text-[13px]")}>{c}</span>)}
        </div>
      )}
    </div>
  );
}

function Journey({ steps }: { steps: ReturnType<typeof useCoachFacts>["journey"] }) {
  return (
    <div className="flex flex-col">
      {steps.map((b) => (
        <div key={b.name} className="flex gap-3.5">
          <div className="flex w-3 flex-none flex-col items-center">
            <span className="mt-[5px] h-3 w-3 flex-none rounded-full border" style={{ background: b.color, borderColor: b.black ? BLACK_BELT_EDGE : b.color }} />
            <span className="mt-1 w-0 flex-1 border-l-2" style={{ borderColor: b.current ? "transparent" : "#333333" }} />
          </div>
          <div className="flex flex-1 items-baseline justify-between gap-3 pb-3">
            <span className="text-[15px] text-white" style={{ fontWeight: b.current ? 600 : 400 }}>{b.name}</span>
            <span className="whitespace-nowrap text-[14px]" style={{ color: b.current ? "#8db097" : "#a6a6a6" }}>{b.current ? `Current${b.year ? ` · ${b.year}` : ""}` : b.year}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function CoachFactsLoadFailed({ f }: { f: ReturnType<typeof useCoachFacts> }) {
  return <PortalLoadFailed title="Couldn't load your profile" safety={LOAD_SAFETY.profile} page="Coach profile" queries={f.queries} />;
}

/** The personal-info form never opens blank: a blank form could be saved over the real details. */
function PersonalLoadFailed({ p }: { p: ReturnType<typeof usePersonal> }) {
  return <PortalLoadFailed title="Couldn't load your personal info" safety={LOAD_SAFETY.profile} page="Coach personal info" queries={p.queries} />;
}

function Desktop({ coach }: { coach: CoachSelf }) {
  const f = useCoachFacts(coach);
  const p = usePersonal();
  const [pwOpen, setPwOpen] = useState(false);
  if (loadFailed(f.queries)) return <CoachFactsLoadFailed f={f} />;
  return (
    <div className="grid items-start gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))] animate-portal-in">
      <div className="flex min-w-0 flex-col gap-6">
        <Cover coach={coach} height={300} desktop programs={f.programs} />
        <CoachBelt coach={coach} desktop />
        <Stats stats={f.stats} desktop />
        <About coach={coach} desktop />
        <p className="m-0 text-[14px] text-portal-sub">Your public profile is managed by the academy.</p>
      </div>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-4 rounded-xl border border-portal-line bg-portal-card p-[22px]">
          <span className="text-[20px] font-bold">Personal info</span>
          {loadFailed(p.queries) ? <PersonalLoadFailed p={p} /> : !p.form ? <PortalPageLoading /> : (
            <>
              <div className="flex flex-col gap-1.5">
                <label className="text-[14px] font-bold" htmlFor="c-phone">Phone Number</label>
                <PortalPhoneInput id="c-phone" value={p.form.phone} onChange={(v) => p.set("phone", v)} className={DESKTOP_FIELD} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <DateField {...birthDatePickerProps()} label="Date of Birth" value={p.form.date_of_birth} onChange={(v) => p.set("date_of_birth", v)} field={DESKTOP_FIELD} labelClassName="text-[14px] font-bold" />
                <div className="flex flex-col gap-1.5">
                  <label className="text-[14px] font-bold" htmlFor="c-gender">Gender</label>
                  <PortalSelect id="c-gender" value={p.form.gender} onChange={(v) => p.set("gender", v)} className={cn(DESKTOP_FIELD, "px-3")}
                    options={[{ value: "", label: "Not set" }, ...GENDERS]} />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[14px] font-bold">Email Address</span>
                <span className="text-[16px] [overflow-wrap:anywhere]">{p.email}</span>
                <span className="text-[13px] text-portal-sub">Contact the academy to change your email</span>
              </div>
              <div className="flex items-center gap-3">
                <PButton tier="primary" disabled={p.busy} onClick={p.save} className={cn(PRIMARY_BTN, "min-h-12 px-7 text-[16px]")}>{p.busy ? "Saving…" : "Save"}</PButton>
                {p.saved && (
                  <span className="flex items-center gap-1.5 text-[15px] text-portal-green">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>Saved
                  </span>
                )}
              </div>
            </>
          )}
        </section>
        {f.journey.length > 0 && (
          <section className="flex flex-col gap-3 rounded-xl border border-portal-line bg-portal-card p-[22px]">
            <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Belt journey</span>
            <Journey steps={f.journey} />
          </section>
        )}
        <PushDeviceSetting desktop />
        <PButton tier="secondary" onClick={() => setPwOpen(true)} className={cn(SECONDARY_BTN, "min-h-12 text-[15px]")}>Change password</PButton>
      </div>
      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} desktop />
    </div>
  );
}

function MobileHub({ coach }: { coach: CoachSelf }) {
  const navigate = useNavigate();
  const f = useCoachFacts(coach);
  const [pwOpen, setPwOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const install = useInstallHow();
  if (loadFailed(f.queries)) return <CoachFactsLoadFailed f={f} />;
  const menu: [string, string, string, () => void][] = [
    ["Personal info", "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", () => navigate(COACH_PATHS.personal)],
    ["Check-in history", "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5M12 7v5l4 2", () => navigate(COACH_PATHS.history, { state: { backLabel: "Profile", backTo: COACH_PATHS.profile } })],
    ["Change password", "M7 11V7a5 5 0 0 1 10 0v4", "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z", () => setPwOpen(true)],
    // On a phone browser only: the coach's account area.
    ...(install.show ? [[INSTALL_LINE, ...PHONE_ICON_PATHS, install.how] as [string, string, string, () => void]] : []),
  ];
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <Cover coach={coach} height={320} desktop={false} programs={f.programs} />
      <CoachBelt coach={coach} desktop={false} />
      <Stats stats={f.stats} desktop={false} />
      <About coach={coach} desktop={false} />
      {f.journey.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Belt journey</div>
          <Journey steps={f.journey} />
        </div>
      )}
      <div className="flex flex-col border-y border-portal-line">
        {menu.map(([label, i1, i2, go], i) => (
          <button key={label} type="button" onClick={go} className="flex min-h-14 w-full items-center gap-3 border-0 bg-transparent py-3 text-left" style={{ borderTop: i ? "1px solid #262626" : undefined }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d={i1} /><path d={i2} /></svg>
            <span className="min-w-0 flex-1 text-[16px] font-medium text-white">{label}</span>
            <RowChevron />
          </button>
        ))}
      </div>
      <PushDeviceSetting desktop={false} />
      <div className="flex min-h-11 items-center gap-2 px-0.5">
        <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: coach.is_active ? "#4ade80" : "#f87171" }} />
        <span className="min-w-0 flex-1 text-[14px] text-portal-sub">{coach.is_active ? "Active coach" : "Inactive coach"} · Public profile managed by the academy</span>
      </div>
      <button type="button" onClick={() => setLogoutOpen(true)} className="-mt-3 min-h-12 w-full whitespace-nowrap rounded-xl border border-portal-edge bg-transparent text-[16px] font-semibold text-portal-red">Sign Out</button>
      <PasswordDialog open={pwOpen} onOpenChange={setPwOpen} desktop={false} />
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} desktop={false} />
      {install.sheet}
    </div>
  );
}

function MobilePersonal() {
  const p = usePersonal();
  if (loadFailed(p.queries)) return <PersonalLoadFailed p={p} />;
  if (!p.form) return <PortalPageLoading />;
  return (
    <div className="flex flex-col gap-6 animate-portal-in">
      <PageTitle desktop={false}>Personal info</PageTitle>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-[14px] font-bold text-white" htmlFor="cm-phone">Phone Number</label>
          <PortalPhoneInput id="cm-phone" value={p.form.phone} onChange={(v) => p.set("phone", v)} className={cn(PHONE_FIELD, "min-h-[52px]")} />
        </div>
        <DateField {...birthDatePickerProps()} label="Date of Birth" value={p.form.date_of_birth} onChange={(v) => p.set("date_of_birth", v)} />
        <SelectField label="Gender" placeholder="Not set" options={[...GENDERS]} value={p.form.gender} onChange={(v) => p.set("gender", v)} />
        {p.saved && (
          <p className="m-0 flex items-center gap-2 text-[15px] text-portal-green">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
            Saved. Your personal info is up to date.
          </p>
        )}
        <StickyActionBar>
          <PButton tier="primary" disabled={p.busy} onClick={p.save} className={cn(PRIMARY_BTN, "min-h-[52px] w-full text-[17px]")}>{p.busy ? "Saving…" : "Save"}</PButton>
        </StickyActionBar>
      </div>
      <div className="flex flex-col gap-3.5 border-t border-portal-line pt-5">
        <div className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sub">Account</div>
        <div className="flex flex-col gap-1">
          <span className="text-[14px] font-bold text-white">Email Address</span>
          <span className="text-[16px] text-white [overflow-wrap:anywhere]">{p.email}</span>
          <span className="text-[14px] text-portal-sub">Contact the academy to change your email</span>
        </div>
      </div>
    </div>
  );
}

export default function CoachProfile() {
  const desktop = useIsPortalDesktop();
  const { pathname } = useLocation();
  const coachQ = useCoachSelf();
  const { data: coach, isPending } = coachQ;
  if (!desktop && pathname.startsWith(COACH_PATHS.personal)) return <MobilePersonal />;
  if (loadFailed(coachQ))
    return <PortalLoadFailed title="Couldn't load your profile" safety={LOAD_SAFETY.profile} page="Coach profile" queries={[coachQ]} />;
  if (isPending || !coach) return <PortalPageLoading />;
  return desktop ? <Desktop coach={coach} /> : <MobileHub coach={coach} />;
}
