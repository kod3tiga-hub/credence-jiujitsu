import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { MobilePlainHero } from "../mobileUi";
import { KICKER_CLS } from "@/lib/typeStyles";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

export type MobileCoachCard = { id: string; name: string; title: string; photo: string; path: string; beltColor: string };

const initialsOf = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

/** `/coaches` below `lg`: a two-column grid of portrait cards with the name below. */
export default function CoachesPageMobile({
  hero,
  coaches,
}: {
  hero: { heading_1?: string; heading_2?: string; subtitle?: string };
  coaches: MobileCoachCard[];
}) {
  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />
      <section className="bg-background px-4 pb-10 pt-1">
        <div className="grid grid-cols-2 gap-2.5">
          {coaches.map((coach, i) => (
            <Link
              key={coach.id}
              to={coach.path}
              className="flex min-w-0 flex-col gap-2.5 text-white transition-transform active:scale-[0.96]"
            >
              <div className={`relative flex ${FRAME_CLS.coachPhoto} items-center justify-center overflow-hidden rounded-[14px] bg-[#121212]`}>
                {coach.photo ? (
                  <img
                    {...responsiveImage(coach.photo, { widths: IMAGE_WIDTHS.card, sizes: "50vw" })}
                    onError={(e) => showOriginalImage(e.currentTarget, coach.photo)}
                    alt={coach.name}
                    // The first row is the page's largest first paint on a phone.
                    loading={i < 2 ? "eager" : "lazy"}
                    {...(i < 2 ? ({ fetchpriority: "high" } as Record<string, string>) : {})}
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover [filter:grayscale(.35)_contrast(1.05)]"
                  />
                ) : (
                  <span className="font-display text-[56px] font-black text-accent/20">{initialsOf(coach.name)}</span>
                )}
                <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,transparent 55%,rgba(0,0,0,.75))" }} aria-hidden="true" />
                <span className="absolute bottom-3 left-3 h-1 w-7 rounded-full" style={{ backgroundColor: coach.beltColor }} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{coach.name}</p>
                <p className="mt-[3px] text-[11px] uppercase tracking-[0.08em] text-white/55">{coach.title}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export type CoachDetailClassRow = { key: string; token: string; name: string; level: string; time: string; path: string | null };
export type CoachLineageNode = { name: string; belt: string; color: string };

// The coach name on the detail cover never grows past this.
const NAME_MAX_PX = 76;

/**
 * `/coaches/:id` below `lg`: the cover with the name rising in, vitals, the story,
 * the teaching philosophy, the classes they teach, and the lineage. Every section is
 * dropped when the coach record has nothing for it.
 */
export function CoachDetailMobile({
  name,
  photo,
  objectPosition,
  vitals,
  vitalsLabel,
  storyLabel,
  story,
  record,
  credentials,
  quote,
  classes,
  classesHeading,
  scheduleLinkLabel,
  lineageHeading,
  lineage,
  selfBelt,
  recordLabel = "Record",
  credentialsLabel = "Credentials",
}: {
  name: string;
  photo: string;
  objectPosition: string;
  vitals: { label: string; value: string; href?: string }[];
  vitalsLabel: string;
  storyLabel: string;
  story: string[];
  record: string;
  credentials: string;
  quote: string;
  classes: CoachDetailClassRow[];
  classesHeading: string;
  scheduleLinkLabel: string;
  lineageHeading: string;
  lineage: CoachLineageNode[];
  selfBelt: string;
  /** Admin → Pages → Coaches → Coach Detail. */
  recordLabel?: string;
  credentialsLabel?: string;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(t);
  }, []);

  const words = name.trim().split(/\s+/).filter(Boolean);
  const line1 = words[0] || name;
  const line2 = words.slice(1).join(" ");
  // Size the name so its longest word fits the phone width: a first guess from the letter
  // count, then measured, because Eurostile Black is wide.
  const longest = Math.max(...words.map((w) => w.length), 1);
  const [nameSize, setNameSize] = useState(() => Math.min(NAME_MAX_PX, Math.floor(320 / (longest * 0.85))));
  const nameRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const h1 = nameRef.current;
    if (!h1) return;
    const fit = () => {
      const lines = Array.from(h1.querySelectorAll<HTMLElement>("[data-name-line]"));
      // scrollWidth, not offsetWidth: a word wider than the line overflows its box.
      const widest = Math.max(...lines.map((el) => el.scrollWidth), 0);
      const room = h1.clientWidth;
      if (!widest || !room) return;
      const size = parseFloat(getComputedStyle(h1).fontSize) || nameSize;
      // Text width scales with the font size, so one pass lands on the fitting size.
      const next = Math.min(NAME_MAX_PX, Math.floor((size * room) / widest));
      if (Math.abs(next - size) >= 1) setNameSize(next);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(h1);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, [name, nameSize]);
  const rise = (delay: number) => ({
    opacity: shown ? 1 : 0,
    transform: shown ? "translateY(0)" : "translateY(105%)",
    transition: `opacity .7s ease-out ${delay}s, transform .85s cubic-bezier(.22,1,.36,1) ${delay}s`,
  });

  const section = "border-t border-[#262626] bg-background";

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <section className="relative flex h-[60vh] min-h-[420px] flex-col overflow-hidden bg-black supports-[height:100svh]:h-[60svh]">
        <div
          className="absolute inset-0 bg-[#121212] [filter:grayscale(.35)_contrast(1.05)]"
          style={{ transform: shown ? "scale(1)" : "scale(1.12)", transition: "transform 2.6s cubic-bezier(.22,1,.36,1)" }}
        >
          {photo ? (
            <img
              {...responsiveImage(photo, { widths: IMAGE_WIDTHS.half, sizes: "100vw" })}
              onError={(e) => showOriginalImage(e.currentTarget, photo)}
              alt={name}
              {...({ fetchpriority: "high" } as Record<string, string>)}
              className="h-full w-full object-cover"
              style={{ objectPosition }}
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <span className="font-display text-[40vw] font-black leading-none text-accent/10">{initialsOf(name)}</span>
            </div>
          )}
        </div>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(90deg,rgba(10,10,10,.85),rgba(10,10,10,.35) 55%,transparent)" }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(0deg,rgba(10,10,10,.95),transparent 45%),linear-gradient(180deg,rgba(10,10,10,.6),transparent 25%)" }}
        />
        <div className="pointer-events-none relative z-[1] flex flex-1 flex-col px-5 pb-8 pt-[104px]">
          <h1
            ref={nameRef}
            className="mt-auto font-display font-black uppercase leading-[0.82] tracking-[-0.02em]"
            style={{ fontSize: `${nameSize}px` }}
          >
            <span className="block overflow-hidden">
              <span data-name-line className="inline-block" style={rise(0.3)}>
                {line1}
              </span>
            </span>
            {line2 ? (
              <span className="block overflow-hidden">
                <span data-name-line className="inline-block text-accent" style={rise(0.44)}>
                  {line2}
                </span>
              </span>
            ) : null}
          </h1>
        </div>
      </section>

      {vitals.length > 0 ? (
        <section className={`${section} px-5 py-8`}>
          <p className={`mb-3.5 ${KICKER_CLS} text-white/45`}>{vitalsLabel}</p>
          <div className="grid grid-cols-2 gap-x-4 border-t border-[#262626]">
            {vitals.map((v) => (
              <div key={v.label} className="min-w-0 border-b border-[#262626]/70 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-white/40">{v.label}</p>
                {v.href ? (
                  <a href={v.href} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-base font-semibold text-accent">
                    {v.value}
                  </a>
                ) : (
                  <p className="mt-1 truncate text-base font-semibold tabular-nums">{v.value}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {story.length > 0 || record || credentials ? (
        <section className={`${section} px-5 pb-9 pt-8`}>
          {story.length > 0 ? (
            <>
              <p className={`mb-2 ${KICKER_CLS} text-accent`}>{storyLabel}</p>
              {story.map((para, i) => (
                <p
                  key={i}
                  className={cn(
                    "whitespace-pre-line text-base",
                    i === 0 ? "leading-[1.65] text-white/[0.82]" : "mt-4 leading-[1.7] text-white/60",
                  )}
                >
                  {para}
                </p>
              ))}
            </>
          ) : null}
          {record ? (
            <>
              <p className={`mb-2 mt-7 ${KICKER_CLS} text-accent`}>{recordLabel}</p>
              <p className="whitespace-pre-line text-[13px] leading-[1.75] text-white/70">{record}</p>
            </>
          ) : null}
          {credentials ? (
            <>
              <p className={`mb-2 mt-6 ${KICKER_CLS} text-accent`}>{credentialsLabel}</p>
              <p className="whitespace-pre-line text-[13px] leading-[1.75] text-white/70">{credentials}</p>
            </>
          ) : null}
        </section>
      ) : null}

      {quote ? (
        <section className={`${section} px-6 py-11 text-center`}>
          <blockquote className="mt-3.5 font-display text-[32px] font-black leading-[1.25] tracking-[-0.01em] [text-wrap:pretty]">{quote}</blockquote>
        </section>
      ) : null}

      {classes.length > 0 ? (
        <section className={`${section} px-5 py-9`}>
          <h2 className="mb-4 font-display text-[32px] font-black uppercase leading-[0.88] tracking-[-0.01em]">{classesHeading}</h2>
          <div className="border-t border-[#262626]">
            {classes.map((cls) => {
              const body = (
                <>
                  <span
                    className={cn(
                      "flex h-12 items-center justify-center rounded-[10px] border border-[#262626] bg-[#121212] px-1 text-center font-semibold text-accent",
                      // A class on many days reads "MTWTFS"; tighten it so it stays inside the box.
                      cls.token.length > 3 ? "text-[10px] tracking-normal" : "text-[11px] tracking-[0.12em]",
                    )}
                  >
                    {cls.token}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold">{cls.name}</span>
                    <span className="text-[13px] text-white/50">
                      {cls.time}
                      {cls.level ? ` · ${cls.level}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-white/35" />
                </>
              );
              const rowCls = "grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#262626]/70 py-3.5 text-white";
              return cls.path ? (
                <Link key={cls.key} to={cls.path} className={`${rowCls} transition-[transform,background-color] active:scale-[0.98] active:bg-white/[0.03]`}>
                  {body}
                </Link>
              ) : (
                <div key={cls.key} className={rowCls}>
                  {body}
                </div>
              );
            })}
          </div>
          <Link
            to="/schedule"
            className="mt-3.5 flex h-12 items-center justify-between rounded-xl border border-[#333] px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent transition-transform active:scale-[0.97]"
          >
            {scheduleLinkLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      ) : null}

      {lineage.length > 0 ? (
        <section className={`${section} px-5 pb-10 pt-9`}>
          <h2 className="font-display text-[32px] font-black uppercase leading-[0.88] tracking-[-0.01em]">{lineageHeading}</h2>
          <div className="relative mt-[22px] pl-[34px]">
            <span
              aria-hidden="true"
              className="absolute bottom-2 left-2 top-2 w-0.5"
              style={{ background: "linear-gradient(#c63232,hsl(var(--accent)))" }}
            />
            {lineage.map((node, i) => (
              <div key={`${node.name}-${i}`} className="relative pb-[22px]">
                <span
                  className="absolute -left-[31px] top-1 h-3 w-3 rounded-full"
                  style={{ backgroundColor: node.color, boxShadow: "0 0 0 4px hsl(var(--background))" }}
                  aria-hidden="true"
                />
                <p className="text-base font-semibold">{node.name}</p>
                <p className="mt-[3px] text-[11px] uppercase tracking-[0.1em] text-white/45">{node.belt}</p>
              </div>
            ))}
            <div className="relative">
              <span
                className="absolute -left-[33px] top-0.5 h-4 w-4 rounded-full bg-accent"
                style={{ boxShadow: "0 0 0 4px hsl(var(--background))" }}
                aria-hidden="true"
              />
              <p className="text-base font-black text-accent">{name}</p>
              <p className="mt-[3px] text-[11px] uppercase tracking-[0.1em] text-white/55">{selfBelt}</p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
