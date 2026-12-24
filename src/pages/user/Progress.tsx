import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { useNavigate } from "react-router-dom";
import { useIsPortalDesktop } from "@/hooks/usePortalLayout";
import { useMemberTraining } from "@/hooks/useMemberPortal";
import { divisionBelts, lastStripeDate, type Achievement } from "@/services/portal/memberTraining";
import { normalizeBelt } from "@/lib/beltUtils";
import { BELT_WAITING_LABEL, BELT_WAITING_TONE } from "@/lib/beltVerification";
import { dayMonthYear, mediumDate, monthLong } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";
import { PageTitle, Chip, CountUp, Kicker, PButton, PortalAvatar, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { statusToneColor } from "@/lib/statusTone";
import { DESIGN_BELT_HEX, beltLook, beltName, beltSwatchStyle, beltWithStripes, type BeltLook } from "@/components/portal/portalTheme";
import { PORTAL_PATHS } from "@/components/portal/portalRoutes";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { EASE } from "@/lib/portalMotion";

/**
  * Progress: belt, belt journey, what the member trains, attendance,
 * the month and the last six months, recent training and achievements - all derived from real
 * bookings and belt promotions for the selected member.
 */

/** A month bar opens My Bookings → History for that month. */
const historyUrl = (month: string) => `${PORTAL_PATHS.bookings}?tab=history&month=${month}`;

function useProgress() {
  const t = useMemberTraining();
  const { member, stats, achievements, promotions, history } = t;
  const belts = divisionBelts(member.division, member.belt);
  const current = member.belt ? belts.indexOf(normalizeBelt(member.belt)) : -1;
  const look = beltLook(member.belt);
  const lastStripe = lastStripeDate(promotions, member.belt, member.stripes);
  const journey = belts.map((c, i) => ({
    name: beltName(c),
    color: DESIGN_BELT_HEX[c],
    swatch: beltSwatchStyle(c),
    isCurrent: i === current,
    isDone: i < current,
    state: i < current ? "Completed" : i === current ? `Current · ${member.stripes} of 4 stripes` : "Not yet",
  }));
  const earned = achievements.filter((a) => a.earned);
  const locked = achievements.filter((a) => !a.earned);
  return { ...t, member, stats, achievements, earned, locked, history, belts, current, look, lastStripe, journey };
}

type P = ReturnType<typeof useProgress>;

const Medal = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="8" r="6" /><path d="M15.5 13 17 22l-5-3-5 3 1.5-9" />
  </svg>
);
const Lock = ({ color = "#6b6b6b", size = 18 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
const Tick = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/** The belt drawn as a bar: its colour with the black stripe tab near the end. */
export function BeltBar({ look, stripes }: { look: BeltLook; stripes: number }) {
  return (
    <div role="img" aria-label="Belt" className="relative h-[34px] overflow-hidden rounded-md" style={{ background: look.background, border: `1px ${look.dashed ? "dashed" : "solid"} ${look.edge}` }}>
      <div className="absolute bottom-0 top-0 flex w-[110px] items-center gap-2 px-3" style={{ right: 40, background: look.tab }}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="h-full w-[7px]" style={{ background: i < stripes ? "#ffffff" : "#262626" }} />
        ))}
      </div>
    </div>
  );
}

// Desktop

function ProgressDesktop({ p }: { p: P }) {
  const navigate = useNavigate();
  const { member, stats } = p;
  const months = stats?.months ?? [];
  const maxM = Math.max(1, ...months.map((m) => m.count));
  const pStats = [
    { value: String(stats?.total ?? 0), label: "Classes all time" },
    { value: String(stats?.monthCount ?? 0), label: "This month" },
    { value: `${stats?.streakWeeks ?? 0} wk`, label: "Streak" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle desktop>{member.isChild ? `${member.firstName}’s Progress` : "My Progress"}</PageTitle>
        <PButton tier="secondary" onClick={() => navigate(PORTAL_PATHS.trainingHistory)} className={cn(SECONDARY_BTN, "min-h-11 px-[18px] text-[15px]")}>Training history</PButton>
      </div>
      <div className="grid items-stretch gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,380px),1fr))" }}>
        <section className="flex flex-col gap-[18px] rounded-xl border border-portal-line bg-portal-card p-6">
          <div className="flex items-center gap-3.5">
            <PortalAvatar photo={member.photo} name={member.name} size={64} />
            <div className="flex flex-col gap-0.5">
              <Kicker>Current belt</Kicker>
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[24px] font-bold">{beltName(member.belt)}</span>
                {member.beltWaiting && <Chip tone={BELT_WAITING_TONE}>{BELT_WAITING_LABEL}</Chip>}
              </span>
              <span className="text-[14px] text-portal-sub">{member.belt ? `${member.stripes} of 4 stripes` : "No belt recorded yet"}</span>
            </div>
          </div>
          <BeltBar look={p.look} stripes={member.stripes} />
          <div className="flex flex-col">
            {p.journey.map((b, i) => {
              const reached = i <= p.current;
              return (
                <div key={b.name} className="flex items-center gap-3 py-[9px]" style={{ borderTop: `1px solid ${i ? "#262626" : "transparent"}` }}>
                  <span className="h-2.5 w-7 flex-none rounded-[3px]" style={{ ...b.swatch, opacity: reached ? 1 : 0.35 }} />
                  <span className="flex-1 text-[15px]" style={{ fontWeight: b.isCurrent ? 700 : 400, color: reached ? "#ffffff" : "#8a8a8a" }}>{b.name}</span>
                  <span className="text-[13px]" style={{ color: b.isCurrent ? "#8db097" : "#8a8a8a" }}>{b.state}</span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="flex flex-col gap-[18px] rounded-xl border border-portal-line bg-portal-card p-6">
          <div className="grid grid-cols-3 gap-4">
            {pStats.map((x) => (
              <div key={x.label} className="flex flex-col gap-1">
                <CountUp value={x.value} className="text-[30px] font-bold leading-none" />
                <span className="text-[13px] text-portal-sub">{x.label}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-2.5">
            <div className="flex justify-between gap-3">
              <Kicker color="#a6a6a6">Classes per month</Kicker>
              <span className="text-[13px] text-portal-dim">Click a month to see those classes</span>
            </div>
            <div className="grid min-h-[200px] flex-1 grid-cols-6 items-end gap-3.5">
              {months.map((m, i) => (
                <button
                  key={m.ym}
                  type="button"
                  aria-label={`${m.label}: ${m.count} classes`}
                  onClick={() => navigate(historyUrl(m.ym), { state: { backLabel: "Progress", backTo: PORTAL_PATHS.progress } })}
                  className="flex h-full flex-col items-stretch justify-end gap-2 bg-transparent p-0 hover:brightness-[1.2]"
                >
                  <span className="text-center text-[14px] font-semibold text-white">{m.count}</span>
                  <span className="min-h-1 rounded-[6px_6px_2px_2px] transition-[height] duration-300 ease-out" style={{ height: `${Math.round((m.count / maxM) * 100)}%`, background: i === months.length - 1 ? "#8db097" : "rgba(141,176,151,.35)" }} />
                  <span className="text-center text-[13px] text-portal-sub">{m.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
      <section className="flex flex-col gap-3.5">
        <div className="flex items-baseline gap-3">
          <h2 className="m-0 text-[22px] font-bold">Achievements</h2>
          <span className="text-[14px] text-portal-sub">{p.earned.length} of {p.achievements.length} earned</span>
          <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_PATHS.achievements)} className="ml-auto min-h-9 bg-transparent p-0 text-[15px] font-bold text-portal-sage"><span>See all achievements</span></button>
        </div>
        <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
          {p.achievements.map((a) => (
            <div
              key={a.name}
              className="flex flex-col gap-2.5 rounded-xl border p-[18px]"
              style={{ borderColor: a.earned ? "rgba(141,176,151,.3)" : "#262626", background: a.earned ? "rgba(141,176,151,.05)" : "#0f0f0f" }}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: a.earned ? "rgba(141,176,151,.12)" : "#1a1a1a" }}>
                {a.earned ? <Medal /> : <Lock />}
              </span>
              <span className="text-[16px] font-semibold" style={{ color: a.earned ? "#ffffff" : "#a6a6a6" }}>{a.name}</span>
              <span className="text-[13px] leading-[1.5] text-portal-sub">{a.sub}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// Phone

function Accordion({ id, title, open, onToggle, children, card }: { id: string; title: string; open: boolean; onToggle: () => void; children: ReactNode; card?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className={cn("flex flex-col", card ? "rounded-xl border border-portal-edge bg-portal-card p-4" : "border-t border-portal-edge px-0.5 pt-4")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="-my-2.5 flex min-h-11 w-full items-center justify-between gap-2.5 bg-transparent p-0 text-left">
        <Kicker>{title}</Kicker>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a6a6a6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 250ms cubic-bezier(.2,0,0,1)" }} aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {/* Opens to its height and closes back (Framer measures "auto"); the inner padding stands
          in for a gap above it, so nothing jumps when it mounts. */}
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="body"
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: { duration: reduce ? 0 : 0.18, ease: [...EASE.in] } }}
            transition={{ duration: reduce ? 0 : 0.24, ease: [...EASE.inOut] }}
          >
            <div data-acc={id} className="flex flex-col gap-3 pt-4">{children}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function LinkRow({ label, onClick, arrowColor = "#8db097" }: { label: string; onClick: () => void; arrowColor?: string }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-2.5 bg-transparent p-0 text-left text-[16px] font-semibold text-portal-sage">
      <span>{label}</span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={arrowColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
    </button>
  );
}

/** Six month bars that grow in once when they scroll into view. */
export function MonthBars({ months, onOpen }: { months: { ym: string; label: string; count: number }[]; onOpen?: (ym: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...months.map((m) => m.count));
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver((es) => {
      if (!es[0]?.isIntersecting) return;
      io.disconnect();
      el.querySelectorAll<HTMLElement>("[data-bar-fill]").forEach((f, i) =>
        f.animate?.([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 400, delay: i * 50, easing: "cubic-bezier(.34,1.3,.64,1)", fill: "backwards" }),
      );
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="grid grid-cols-6 gap-2">
      {months.map((m, i) => (
        <button
          key={m.ym}
          type="button"
          data-tier-lock="1"
          aria-label={onOpen ? `${monthLong(m.ym)}: ${m.count} classes. Open in My bookings` : `${monthLong(m.ym)}: ${m.count} classes`}
          disabled={!onOpen}
          onClick={() => onOpen?.(m.ym)}
          className={cn("flex flex-col items-center gap-1.5 rounded-md bg-transparent px-0 py-1", onOpen && "hover:bg-[rgba(141,176,151,.08)]")}
        >
          <span className="text-[14px] font-semibold text-white">{m.count}</span>
          <span className="flex h-24 w-full items-end overflow-hidden rounded bg-portal-chip">
            <span data-bar-fill="" className="block w-full origin-bottom rounded-[4px_4px_0_0]" style={{ height: `${(m.count / max) * 100}%`, background: i === months.length - 1 ? "#8db097" : "rgba(141,176,151,.35)" }} />
          </span>
          <span className={cn("flex items-center gap-0.5 text-[14px] text-portal-light", onOpen && "underline decoration-portal-ghost underline-offset-[3px]")}>{m.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AchievementPreview({ items }: { items: Achievement[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((a) => (
        <div key={a.name} className="flex flex-col gap-1.5 py-3" style={{ borderTop: `2px solid ${a.earned ? "rgba(141,176,151,.3)" : "#333333"}` }}>
          {a.earned ? <Tick /> : <Lock color="#a6a6a6" size={20} />}
          <span className="text-[15px] font-bold leading-[1.3]" style={{ color: a.earned ? "#ffffff" : "#a6a6a6" }}>{a.name}</span>
          <span className="text-[14px] leading-[1.5] text-portal-sub">{a.short}</span>
        </div>
      ))}
    </div>
  );
}

function ProgressMobile({ p }: { p: P }) {
  const navigate = useNavigate();
  const { member, stats } = p;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const open = (k: string) => !closed[k];
  const toggle = (k: string) => setClosed((c) => ({ ...c, [k]: !c[k] }));
  const weeks = stats?.weeks ?? [];
  const maxW = Math.max(3, ...weeks.map((w) => w.count));
  const mix = stats?.mix ?? [];
  const maxMix = Math.max(1, mix[0]?.count ?? 1);
  const o = stats?.outcome ?? { attended: 0, cancelled: 0, noShow: 0, booked: 0 };
  const pct = (n: number) => (o.booked ? `${((n / o.booked) * 100).toFixed(1)}%` : "0%");
  const n = (x: number) => `${x} ${x === 1 ? "class" : "classes"}`;
  const planned = stats?.monthPlanned ?? 0;
  const monthCount = stats?.monthCount ?? 0;
  const recent = p.history.filter((b) => b.status === "attended" || b.status === "checked_in").slice(0, 4);
  const preview = [...p.earned.slice(-3).reverse(), ...p.locked.slice(0, 1)];
  const stripeLine = member.belt
    ? `${member.stripes} of 4 stripes.${p.lastStripe ? ` Last stripe on ${dayMonthYear(p.lastStripe)}.` : ""} Stripes and belts are awarded by the coaches.`
    : "No belt recorded yet. Stripes and belts are awarded by the coaches.";
  const monthName = monthLong(p.today.slice(0, 7));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageTitle desktop={false}>{member.isChild ? `${member.firstName}’s` : "My"} Progress</PageTitle>
        <p className="m-0 mt-1.5 text-[16px] leading-[1.5] text-portal-sub">{member.isChild ? `Showing ${member.firstName}’s training.` : "Your training at Credence Jiu Jitsu."}</p>
      </div>

      <Accordion id="belt" title="Belt progress" open={open("belt")} onToggle={() => toggle("belt")} card>
        <div className="flex items-center gap-3">
          <span className="h-4 w-10 flex-none rounded-full" style={beltSwatchStyle(member.belt)} />
          <span className="text-[20px] font-bold text-white [text-wrap:balance]">{beltWithStripes(member.belt, member.stripes)}</span>
          {member.beltWaiting && <Chip tone={BELT_WAITING_TONE} className="flex-none">{BELT_WAITING_LABEL}</Chip>}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            // Earned stripes fill in once, left to right, when the page opens.
            <div key={i} className="relative h-3 overflow-hidden rounded border border-portal-edge bg-[#262626]">
              {i < member.stripes && <span className="portal-fill-x absolute inset-0 bg-white" style={{ animationDelay: `${180 + i * 80}ms` }} />}
            </div>
          ))}
        </div>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">{stripeLine}</p>
        {!member.isChild && <LinkRow label="Update declared belt" onClick={() => navigate(`${PORTAL_PATHS.profile}/edit/bjj`)} />}
      </Accordion>

      <Accordion id="journey" title="Belt journey" open={open("journey")} onToggle={() => toggle("journey")}>
        <div className="flex flex-col">
          {p.journey.map((b, i) => (
            <div key={b.name} className="flex items-center gap-3 border-b border-portal-line py-3">
              <span className="h-3 w-7 flex-none rounded-full" style={{ ...b.swatch, opacity: i > p.current ? 0.6 : 1 }} />
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="line-clamp-2 text-[16px] font-semibold" style={{ color: i > p.current ? "#a6a6a6" : "#ffffff" }}>{b.name}</span>
                <span className="text-[14px]" style={{ color: b.isCurrent ? "#8db097" : "#a6a6a6" }}>{b.state}</span>
              </div>
              {b.isCurrent && (
                <div className="flex flex-none gap-1">
                  {[0, 1, 2, 3].map((d) => <span key={d} className="h-2.5 w-2.5 rounded-full border border-portal-edge" style={{ background: d < member.stripes ? "#ffffff" : "#262626" }} />)}
                </div>
              )}
              {b.isDone && <Tick />}
            </div>
          ))}
          <p className="m-0 mt-3 text-[14px] leading-[1.5] text-portal-sub">Coaches decide promotions. The number of classes alone does not earn a belt.</p>
          {!member.isChild && <LinkRow label="Promotion history" onClick={() => navigate(`${PORTAL_PATHS.profile}/edit/belt`)} />}
        </div>
      </Accordion>

      <Accordion id="mix" title="Classes you train" open={open("mix")} onToggle={() => toggle("mix")}>
        {mix.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">No classes attended yet.</p>}
        {mix.map((c, i) => (
          <div key={c.name} className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-3">
              <span className="text-[16px] text-white">{c.name}</span>
              <span className="text-[14px] text-portal-sub">{n(c.count)}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-portal-line">
              <div className="portal-fill-x h-full rounded-full bg-portal-sage" style={{ width: `${(c.count / maxMix) * 100}%`, animationDelay: `${i * 50}ms` }} />
            </div>
          </div>
        ))}
      </Accordion>

      <Accordion id="bookings" title="Your bookings" open={open("bookings")} onToggle={() => toggle("bookings")}>
        <p className="m-0 text-[16px] leading-[1.5] text-white">
          {member.isChild ? `${member.firstName} came to` : "You came to"} {o.attended} of {member.isChild ? "" : "your "}{o.booked} booked classes.
        </p>
        <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full">
          {/* Status tones, except Cancelled is grey here: beside a red No Show it must read apart. */}
          <div style={{ width: pct(o.attended), background: statusToneColor("success") }} />
          <div style={{ width: pct(o.cancelled), background: statusToneColor("neutral") }} />
          <div style={{ width: pct(o.noShow), background: statusToneColor("error") }} />
        </div>
        <div className="flex flex-col gap-1.5">
          {[["Attended", o.attended, statusToneColor("success")], ["Cancelled", o.cancelled, statusToneColor("neutral")], ["No Show", o.noShow, statusToneColor("error")]].map(([label, count, color]) => (
            <div key={label as string} className="flex items-center gap-2.5">
              <span className="h-3 w-3 rounded" style={{ background: color as string }} />
              <span className="flex-1 text-[14px] text-white">{label}</span>
              <span className="text-[14px] text-portal-sub">{n(count as number)}</span>
            </div>
          ))}
        </div>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Only checked-in classes count as attended.</p>
      </Accordion>

      <Accordion id="month" title="This month" open={open("month")} onToggle={() => toggle("month")}>
        <div className="flex flex-wrap items-baseline gap-1">
          <span className="text-[16px] font-medium text-white">{monthCount} classes attended</span>
          <span className="text-[16px] text-portal-sub">in {monthName}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="h-3 overflow-hidden rounded-full bg-portal-line">
            <div className="h-full rounded-full bg-portal-sage" style={{ width: `${planned ? Math.round((monthCount / planned) * 100) : 0}%` }} />
          </div>
          <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">
            {monthCount} of the {planned} classes {member.isChild ? "" : "you "}planned this month.
          </p>
        </div>
        <div className="h-px bg-portal-line" />
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(weeks.length, 1)},1fr)` }}>
          {weeks.map((w) => (
            <div key={w.label} className="flex flex-col items-center gap-1.5">
              <span className="text-[14px] text-portal-sub">{w.current ? "Now" : w.count}</span>
              <div className="flex h-16 w-full items-end overflow-hidden rounded bg-portal-chip">
                <div className="w-full" style={{ height: `${(w.count / maxW) * 100}%`, background: w.count >= 2 ? "#8db097" : "#5b7a64" }} />
              </div>
              <span className="text-[14px] text-portal-sub">{w.label}</span>
            </div>
          ))}
        </div>
      </Accordion>

      <Accordion id="six" title="Last 6 months" open={open("six")} onToggle={() => toggle("six")}>
        <MonthBars months={stats?.months ?? []} onOpen={(ym) => navigate(historyUrl(ym), { state: { backLabel: "Progress", backTo: PORTAL_PATHS.progress } })} />
        <p className="m-0 flex items-center gap-1.5 text-[14px] leading-[1.5] text-portal-sub">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8db097" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M9 11V6a3 3 0 0 1 6 0v5" /><path d="M5 11h14l-1 10H6z" /></svg>
          Tap a month to see those classes in My bookings.
        </p>
      </Accordion>

      <Accordion id="recent" title="Recent training" open={open("recent")} onToggle={() => toggle("recent")}>
        {recent.length === 0 && <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">No classes attended yet.</p>}
        {recent.map((b) => (
          <div key={b.id} className="flex items-start gap-3 border-b border-portal-line py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[14px] text-portal-sub">{mediumDate(b.date)}</span>
              <span className="line-clamp-2 text-[16px] font-bold text-white">{b.name}</span>
              <span className="truncate text-[14px] text-portal-sub">{[b.start && b.end ? `${b.start}–${b.end}` : "", b.coach].filter(Boolean).join(" · ")}</span>
            </div>
          </div>
        ))}
        <LinkRow label="View all training" arrowColor="#a6a6a6" onClick={() => navigate(PORTAL_PATHS.trainingHistory)} />
      </Accordion>

      <Accordion id="ach" title="Achievements" open={open("ach")} onToggle={() => toggle("ach")}>
        <AchievementPreview items={preview} />
        <LinkRow label="View all achievements" arrowColor="#a6a6a6" onClick={() => navigate(PORTAL_PATHS.achievements)} />
      </Accordion>
    </div>
  );
}

export default function Progress() {
  const desktop = useIsPortalDesktop();
  const p = useProgress();
  if (loadFailed(p.queries))
    return <PortalLoadFailed title="Couldn't load your progress" safety={LOAD_SAFETY.training} page="My Progress" queries={p.queries} />;
  if (p.isPending) return <PortalPageLoading />;
  return desktop ? <ProgressDesktop p={p} /> : <ProgressMobile p={p} />;
}

