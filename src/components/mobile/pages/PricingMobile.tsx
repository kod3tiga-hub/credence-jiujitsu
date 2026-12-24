import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Info, MessageCircle, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANGLE_CLIP, MobileChevron, MobilePlainHero } from "../mobileUi";
import { KICKER_CLS } from "@/lib/typeStyles";

/** A Visit Pass for visitors: `offer` = "2 visits · valid 30 days · Open Mat", `to` = where Get pass leads. */
export type MobileDropIn = { id: string; name: string; price: string; offer: string; to: string; color: string };
export type MobileDuration = { value: number | "all"; label: string; discount: number };
export type MobilePlan = {
  id: string;
  months: number;
  isKids: boolean;
  label: string;
  access: string;
  price: string;
  perMonth: string;
  description: string;
  classes: string[];
  color: string;
  savePercent: number;
  whatsappLink: string;
};

const KIDS_BADGE = "#e8c27a";

/**
 * `/pricing` below `lg`: drop-in passes, duration pills, the packages for the chosen
 * duration as cards ("All" switches to an expandable list), shared features, and How to
 * Purchase. The bright sage band of the desktop page is a dark panel here (all guest
 * pages are dark on mobile).
 */
export default function PricingMobile({
  hero,
  dropInLabel,
  dropIns,
  durations,
  plans,
  features,
  labels,
  howTo,
}: {
  hero: { heading_1?: string; heading_2?: string; subtitle?: string };
  dropInLabel: string;
  dropIns: MobileDropIn[];
  durations: MobileDuration[];
  plans: MobilePlan[];
  features: string[];
  labels: {
    savePrefix: string;
    saveSuffix: string;
    perMonthSuffix: string;
    saveVsMonthly: string;
    classAccess: string;
    join: string;
    include: string;
  };
  howTo: { title: string; steps: { step: string; title: string; desc: string }[]; ctaLabel: string; link: string; notice: string };
}) {
  const firstDuration = durations.find((d) => d.value !== "all")?.value ?? "all";
  const [duration, setDuration] = useState<number | "all">(firstDuration);
  const [openPlan, setOpenPlan] = useState<string | null>(null);

  useEffect(() => {
    if (!durations.some((d) => d.value === duration)) setDuration(firstDuration);
  }, [durations, duration, firstDuration]);

  const shown = duration === "all" ? plans : plans.filter((p) => p.months === duration);
  const saveShort = (p: MobilePlan) => `${labels.savePrefix} ${p.savePercent}${labels.saveSuffix}`;

  const joinButton = (p: MobilePlan) => (
    <a
      href={p.whatsappLink}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-11 items-center justify-center gap-2 rounded-xl bg-accent text-[13px] font-bold text-background transition-[transform,gap] duration-200 active:scale-[0.97] active:gap-3"
    >
      {labels.join}
      <ArrowRight className="h-[15px] w-[15px]" />
    </a>
  );

  const classChips = (p: MobilePlan, outlined: boolean) => (
    <div className="flex flex-wrap gap-[5px]">
      {p.classes.map((name) => (
        <span
          key={name}
          className={cn(
            "inline-flex items-center gap-[5px] rounded-full px-2.5 py-1 text-[11px] text-white/75",
            outlined ? "border border-white/15" : "bg-white/[0.06]",
          )}
        >
          <Check className="h-[11px] w-[11px]" strokeWidth={2.6} style={{ color: p.color }} />
          {name}
        </span>
      ))}
    </div>
  );

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />

      {dropIns.length > 0 ? (
        <section className="bg-background px-5 pb-2 pt-1">
          <p className={`mb-2.5 ${KICKER_CLS} text-white/60`}>{dropInLabel}</p>
          <div className="overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212]">
            {dropIns.map((d, i) => (
              <Link
                key={d.id}
                to={d.to}
                className="flex items-center gap-3 px-4 py-3.5 active:bg-white/[0.03]"
                style={{ borderTop: i === 0 ? "none" : "1px solid #262626" }}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                  style={{ backgroundColor: `${d.color}26`, color: d.color }}
                >
                  <Users className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold">{d.name}</span>
                  <span className="mt-0.5 block text-[13px] text-[#a6a6a6]">{d.offer}</span>
                </span>
                <span className="text-right">
                  <span className="block text-base font-black leading-none">{d.price}</span>
                  <span className="mt-1 block text-[12px] font-bold uppercase tracking-[0.08em] text-accent">Get pass</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-accent" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {durations.length > 1 ? (
        <section className="bg-background pb-2 pt-6">
          <div className="scrollbar-hide flex gap-2 overflow-x-auto px-5">
            {durations.map((d) => {
              const on = duration === d.value;
              return (
                <button
                  key={String(d.value)}
                  type="button"
                  onClick={() => setDuration(d.value)}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-[42px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold transition-[background-color,border-color,color,transform] duration-200 active:scale-95",
                    on ? "border-accent bg-accent/15 text-accent" : "border-[#333] text-white/75",
                  )}
                >
                  {d.label}
                  {d.discount > 0 ? (
                    <span className="rounded-full bg-white/[0.12] px-1.5 py-0.5 text-[11px] font-semibold text-neutral-200">
                      {labels.savePrefix} {d.discount}
                      {labels.saveSuffix}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="flex flex-col gap-2.5 bg-background px-5 pb-2 pt-4">
        {duration !== "all" ? (
          shown.map((p) => (
            <article
              key={p.id}
              className="flex flex-col gap-3 rounded-[14px] border bg-[#121212] p-4"
              style={{ borderColor: `${p.color}cc` }}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: p.color }}>
                    {p.label}
                  </p>
                  <p className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap text-[32px] font-bold leading-none tabular-nums">
                    <span className="text-[0.6em] font-medium text-white/80">Rp</span>
                    {p.price}
                  </p>
                  <p className="mt-[5px] text-[13px] text-[#a6a6a6]">
                    {p.perMonth} {labels.perMonthSuffix}
                    {p.savePercent > 0 ? (
                      <>
                        {" · "}
                        <span className="font-semibold" style={{ color: p.color }}>
                          {saveShort(p)}
                        </span>
                      </>
                    ) : null}
                  </p>
                </div>
                {p.isKids ? (
                  <span className="shrink-0 rounded-full bg-[rgba(217,164,65,0.14)] px-[9px] py-1 text-[11px] font-semibold" style={{ color: KIDS_BADGE }}>
                    Kids program
                  </span>
                ) : p.access ? (
                  <span className="max-w-[45%] shrink-0 rounded-full border border-white/[0.14] px-2 py-1 text-right text-[11px] font-medium uppercase tracking-[0.08em] text-white/65">
                    {p.access}
                  </span>
                ) : null}
              </div>
              {p.description ? <p className="text-[13px] leading-[1.55] text-white/70">{p.description}</p> : null}
              {p.classes.length > 0 ? classChips(p, false) : null}
              {joinButton(p)}
            </article>
          ))
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#262626] bg-[#121212]">
            {shown.map((p, i) => {
              const open = openPlan === p.id;
              return (
                <div
                  key={p.id}
                  className="transition-colors duration-200"
                  style={{ borderTop: i === 0 ? "none" : "1px solid #262626", backgroundColor: open ? "rgba(255,255,255,.03)" : "transparent" }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenPlan(open ? null : p.id)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-white transition-transform active:scale-[0.985]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: p.color }}>
                        {p.label}
                      </p>
                      {p.access ? (
                        <p className="mt-[3px] text-[11px] font-medium uppercase tracking-[0.08em] text-white/50">{p.access}</p>
                      ) : null}
                      <p className="mt-1.5 whitespace-nowrap text-base font-bold">Rp {p.price}</p>
                      <p className="mt-0.5 text-[11px] text-[#a6a6a6]">
                        {p.perMonth} {labels.perMonthSuffix}
                        {p.savePercent > 0 ? (
                          <>
                            {" · "}
                            <span className="font-semibold text-amber-500">{saveShort(p)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <MobileChevron open={open} color={p.color} />
                  </button>
                  <div
                    className="grid transition-[grid-template-rows] duration-380 ease-sheet"
                    style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={cn(
                          "flex flex-col gap-3 px-4 pb-4 transition-[opacity,transform] duration-300",
                          open ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0",
                        )}
                      >
                        {p.description ? <p className="text-[13px] leading-[1.6] text-white/70">{p.description}</p> : null}
                        {p.classes.length > 0 ? (
                          <div>
                            <p className={`mb-2 ${KICKER_CLS} text-white/45`}>{labels.classAccess}</p>
                            {classChips(p, true)}
                          </div>
                        ) : null}
                        {p.savePercent > 0 ? (
                          <p className="text-[13px] font-semibold" style={{ color: p.color }}>
                            {labels.saveVsMonthly.replace("{percent}", String(p.savePercent))}
                          </p>
                        ) : null}
                        {joinButton(p)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {features.length > 0 ? (
          <div className="rounded-[14px] border border-white/10 bg-[rgba(18,18,18,0.4)] p-4">
            {labels.include ? (
              <p className={`mb-3 ${KICKER_CLS} text-white/60`}>{labels.include}</p>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              {features.map((f) => (
                <span key={f} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-[11px] py-[5px] text-[13px] text-white/75">
                  <Check className="h-[13px] w-[13px] text-accent" strokeWidth={2.4} />
                  {f}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="mt-8 border-t border-[#262626] bg-[#121212] px-5 py-9 text-white">
        <h2 className="font-display text-[32px] font-black uppercase leading-[0.9] tracking-[-0.01em]">{howTo.title}</h2>
        <div className="mt-5 flex flex-col gap-3.5">
          {howTo.steps.map((st) => (
            <div key={st.step} className="grid grid-cols-[40px_minmax(0,1fr)] items-start gap-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-base font-bold text-background">
                {st.step}
              </span>
              <div>
                <h3 className="text-base font-black">{st.title}</h3>
                <p className="mt-[3px] text-[13px] leading-normal text-white/70">{st.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <a
          href={howTo.link}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "mt-[22px] flex h-[52px] items-center justify-center gap-2.5 bg-white text-[13px] font-bold uppercase tracking-[0.14em] text-background transition-[transform,gap] duration-200 active:scale-[0.97] active:gap-3.5",
            ANGLE_CLIP,
          )}
        >
          <MessageCircle className="h-4 w-4" />
          {howTo.ctaLabel}
        </a>
        {howTo.notice ? (
          <p className="mt-4 flex items-start gap-2 text-[13px] leading-normal text-white/60">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            {howTo.notice}
          </p>
        ) : null}
      </section>
    </div>
  );
}
