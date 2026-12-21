import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { KICKER_CLS } from "@/lib/typeStyles";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

export type ClassDetailTime = { id: string; day: string; oneTime: boolean; time: string; coaches: string };
export type ClassDetailCoach = { id: string; name: string; path: string; photo: string; beltColor: string; belt: string };

/** One body style for every paragraph and list line, so the overview reads as one block. */
const BODY = "text-[15px] leading-[1.65] text-white/75";

const initialsOf = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

/**
 * `/classes/*` below `lg`, built like the coach detail page: a cover with the name
 * rising in, the class facts, the overview, when it runs, and who teaches it. Every
 * section is dropped when the class has nothing for it. The sticky trial bar carries
 * the call to action, so there is no closing band.
 */
export default function ClassDetailMobile({
  name,
  description,
  fullDescription,
  heroImage,
  vitals,
  learn,
  bring,
  times,
  coaches,
  labels,
}: {
  name: string;
  description: string;
  fullDescription: string;
  heroImage: string;
  vitals: { label: string; value: string }[];
  learn: string[];
  bring: string[];
  times: ClassDetailTime[];
  coaches: ClassDetailCoach[];
  labels: {
    overview: string;
    learn: string;
    bring: string;
    timetableHeading: string;
    timetableLink: string;
    teamHeading: string;
  };
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(t);
  }, []);

  const words = name.trim().split(/\s+/).filter(Boolean);
  const line1 = words[0] || name;
  const line2 = words.slice(1).join(" ");
  // Size the name so its longest word fits the width of a phone.
  const longest = Math.max(...words.map((w) => w.length), 1);
  const nameSize = Math.min(76, Math.floor(340 / (longest * 0.66)));
  const rise = (delay: number) => ({
    opacity: shown ? 1 : 0,
    transform: shown ? "translateY(0)" : "translateY(105%)",
    transition: `opacity .7s ease-out ${delay}s, transform .85s cubic-bezier(.22,1,.36,1) ${delay}s`,
  });

  // `fullDescription` falls back to `description`, so never print the same text twice.
  const story = Array.from(new Set([description, fullDescription].map((s) => s.trim()).filter(Boolean)));
  const section = "border-t border-[#262626] bg-background";
  const rowCls = "grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#262626]/70 py-3.5 text-white";

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <section className="relative flex h-[60vh] min-h-[420px] flex-col overflow-hidden bg-black supports-[height:100svh]:h-[60svh]">
        <div
          className="absolute inset-0 bg-[#121212] [filter:grayscale(.35)_contrast(1.05)]"
          style={{ transform: shown ? "scale(1)" : "scale(1.12)", transition: "transform 2.6s cubic-bezier(.22,1,.36,1)" }}
        >
          {heroImage ? (
            <img
              {...responsiveImage(heroImage, { widths: IMAGE_WIDTHS.half, sizes: "100vw" })}
              onError={(e) => showOriginalImage(e.currentTarget, heroImage)}
              alt={name}
              // The page's largest first paint on a phone.
              {...({ fetchpriority: "high" } as Record<string, string>)}
              className="h-full w-full object-cover"
            />
          ) : null}
        </div>
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(90deg,rgba(10,10,10,.85),rgba(10,10,10,.35) 55%,transparent)" }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(0deg,rgba(10,10,10,.95),transparent 45%),linear-gradient(180deg,rgba(10,10,10,.6),transparent 25%)" }}
        />
        <Link
          to="/#classes"
          className="absolute left-5 top-[100px] z-[2] inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-[rgba(10,10,10,0.5)] pl-2.5 pr-3.5 text-[13px] font-semibold uppercase tracking-[0.08em] text-white backdrop-blur-md transition-transform active:scale-[0.94]"
        >
          <ChevronLeft className="h-4 w-4" />
          Classes
        </Link>
        <div className="pointer-events-none relative z-[1] flex flex-1 flex-col px-5 pb-8 pt-[150px]">
          <div className="mt-auto">
            <h1 className="font-display font-black uppercase leading-[0.82] tracking-[-0.02em]" style={{ fontSize: `${nameSize}px` }}>
              <span className="block overflow-hidden">
                <span className="inline-block" style={rise(0.3)}>
                  {line1}
                </span>
              </span>
              {line2 ? (
                <span className="block overflow-hidden">
                  <span className="inline-block text-accent" style={rise(0.44)}>
                    {line2}
                  </span>
                </span>
              ) : null}
            </h1>
          </div>
        </div>
      </section>

      {vitals.length > 0 ? (
        <section className={`${section} px-5 py-8`}>
          <div className="grid grid-cols-2 gap-x-4 border-t border-[#262626]">
            {vitals.map((v) => (
              <div key={v.label} className="min-w-0 border-b border-[#262626]/70 py-3">
                <p className="text-[11px] uppercase tracking-[0.16em] text-white/50">{v.label}</p>
                <p className="mt-1 truncate text-base font-semibold tabular-nums">{v.value}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {story.length > 0 || learn.length > 0 || bring.length > 0 ? (
        <section className={`${section} px-5 pb-9 pt-8`}>
          {story.length > 0 ? (
            <>
              <p className={`mb-2 ${KICKER_CLS} text-accent`}>{labels.overview}</p>
              {story.map((para, i) => (
                <p
                  key={i}
                  className={cn(
                    BODY,
                    "whitespace-pre-line",
                    i > 0 && "mt-4",
                  )}
                >
                  {para}
                </p>
              ))}
            </>
          ) : null}
          {learn.length > 0 ? (
            <>
              <p className={`mb-2 mt-7 ${KICKER_CLS} text-accent`}>{labels.learn}</p>
              <ul className="space-y-2">
                {learn.map((item, i) => (
                  <li key={`${item}-${i}`} className={cn(BODY, "flex gap-3")}>
                    <span className="shrink-0 font-semibold tabular-nums text-accent">{String(i + 1).padStart(2, "0")}</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {bring.length > 0 ? (
            <>
              <p className={`mb-2 mt-6 ${KICKER_CLS} text-accent`}>{labels.bring}</p>
              <p className={BODY}>{bring.join(" · ")}</p>
            </>
          ) : null}
        </section>
      ) : null}

      {times.length > 0 ? (
        <section className={`${section} px-5 py-9`}>
          <h2 className="mb-4 font-display text-[32px] font-black uppercase leading-[0.88] tracking-[-0.01em]">{labels.timetableHeading}</h2>
          <div className="border-t border-[#262626]">
            {times.map((t) => (
              <div key={t.id} className={rowCls}>
                <span className="flex h-12 items-center justify-center rounded-[10px] border border-[#262626] bg-[#121212] text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                  {t.day.slice(0, 3)}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-base font-semibold">
                    <span className="truncate">{t.day}</span>
                    {t.oneTime ? (
                      <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-accent">One-time</span>
                    ) : null}
                  </span>
                  <span className="block truncate text-[13px] text-white/50">
                    <span className="tabular-nums">{t.time}</span>
                    {t.coaches ? ` · ${t.coaches}` : ""}
                  </span>
                </span>
                <span />
              </div>
            ))}
          </div>
          <Link
            to="/schedule"
            className="mt-3.5 flex h-12 items-center justify-between rounded-xl border border-[#333] px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent transition-transform active:scale-[0.97]"
          >
            {labels.timetableLink}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      ) : null}

      {coaches.length > 0 ? (
        <section className={`${section} px-5 pb-10 pt-9`}>
          <h2 className="mb-4 font-display text-[32px] font-black uppercase leading-[0.88] tracking-[-0.01em]">{labels.teamHeading}</h2>
          <div className="border-t border-[#262626]">
            {coaches.map((coach) => (
              <Link
                key={coach.id}
                to={coach.path}
                className={`${rowCls} transition-[transform,background-color] active:scale-[0.98] active:bg-white/[0.03]`}
              >
                <span className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-[10px] border border-[#262626] bg-[#121212]">
                  {coach.photo ? (
                    <img
                      {...responsiveImage(coach.photo, { widths: IMAGE_WIDTHS.logo, sizes: "56px" })}
                      onError={(e) => showOriginalImage(e.currentTarget, coach.photo)}
                      alt={coach.name}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover [filter:grayscale(.35)_contrast(1.05)]"
                    />
                  ) : (
                    <span className="font-display text-lg font-black text-accent/40">{initialsOf(coach.name)}</span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">{coach.name}</span>
                  {coach.belt ? (
                    <span className="flex items-center gap-2 text-[13px] text-white/50">
                      <span className="h-1 w-5 rounded-full" style={{ backgroundColor: coach.beltColor }} aria-hidden="true" />
                      {coach.belt}
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="h-4 w-4 text-white/35" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
