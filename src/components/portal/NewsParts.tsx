import { Link, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { PORTAL_NEWS_PATH, newsCardTagCls, type ComingUpCard } from "@/lib/newsPublic";
import { loadFailed } from "@/lib/recoveryHelp";
import { usePortalComingUp, usePortalRibbon } from "@/hooks/usePortalNews";
import { ribbonHref, ribbonIsUrgent } from "@/services/portal/portalNews";
import { ClassPhotoImg, PortalIcon, RowChevron } from "@/components/portal/PortalUI";
import { LOAD_SAFETY, PortalLoadFailed } from "@/components/portal/PortalLoadState";
import { CARD_SHADOW } from "@/components/portal/portalTheme";

/**
 * News & Events pieces of the member and coach portals: the card, the
 * dashboard carousel and the announcement ribbon. Links open the portal's own pages.
 */

const MINI_ICON = {
  calendar: ["M8 2v4M16 2v4M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  pin: ["M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z", "M12 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"],
};

/** A 16px inline icon in front of a date or a place. */
export function MiniIcon({ name, color = "#a6a6a6" }: { name: keyof typeof MINI_ICON; color?: string }) {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mt-[3px] flex-none" aria-hidden>
      {MINI_ICON[name].map((p) => <path key={p} d={p} />)}
    </svg>
  );
}

/** The kind chip - the public site's colours (a fact about the item). */
export function NewsKindChip({ kind, label, className }: { kind: ComingUpCard["kind"]; label: string; className?: string }) {
  return (
    <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-[.06em]", newsCardTagCls(kind), className)}>
      {label}
    </span>
  );
}

/** Where a page opened from a card goes back to ("Home", "News & Events"). */
export interface NewsBackState {
  backLabel: string;
  backTo: string;
}

/**
 * One item in the portal: the cover in the poster frame, the kind and date, the title, where. A
 * card without a page (a special class no longer on the timetable) is not a link.
 */
export function PortalNewsCard({ card, back, className }: { card: ComingUpCard; back?: NewsBackState; className?: string }) {
  const frame = cn(
    "flex flex-col overflow-hidden rounded-xl border border-portal-line bg-portal-card text-left text-white no-underline hover:border-portal-edge-hi hover:text-white",
    className,
  );
  if (!card.href)
    return <div className={frame} style={{ boxShadow: CARD_SHADOW }} data-news-card={card.key}><CardBody card={card} /></div>;
  return (
    <Link to={card.href} state={back} className={frame} style={{ boxShadow: CARD_SHADOW }} data-news-card={card.key}>
      <CardBody card={card} />
    </Link>
  );
}

/**
 * The carousel at the bottom of the member dashboard and the coach home: upcoming events,
 * competitions and special classes, then the latest news, at most six; hidden when empty. A read
 * that failed shows the recovery box - never "nothing coming up".
 */
export function PortalComingUp({ desktop, back }: { desktop: boolean; back: NewsBackState }) {
  const navigate = useNavigate();
  const { cards, queries, isPending } = usePortalComingUp();

  if (loadFailed(queries))
    return <PortalLoadFailed title="Couldn't load news & events" safety={LOAD_SAFETY.news} page="Home · News & events" queries={queries} />;
  if (isPending || cards.length === 0) return null;

  const header = (
    <div className="flex items-baseline justify-between gap-3">
      {desktop
        ? <h2 className="m-0 text-[22px] font-bold">News & events</h2>
        : <span className="text-[13px] font-bold uppercase tracking-[.06em] text-portal-sage">News & events</span>}
      <button type="button" data-tier="ghost" onClick={() => navigate(PORTAL_NEWS_PATH, { state: back })} className="min-h-11 whitespace-nowrap bg-transparent p-0 text-[15px] font-bold text-portal-sage">
        <span>See all</span>
      </button>
    </div>
  );

  return (
    <section data-portal-coming-up="" className="flex flex-col gap-3.5">
      {header}
      {/* One swipeable row on both sizes, so six posters never stack into a wall at the bottom of Home. */}
      <div
        className={cn("portal-noscroll flex snap-x snap-mandatory overflow-x-auto", desktop ? "gap-4" : "-mx-6 gap-3 px-6")}
        style={{ scrollPadding: desktop ? undefined : "0 24px", overscrollBehaviorX: "contain" }}
      >
        {cards.map((c) => <PortalNewsCard key={c.key} card={c} back={back} className={cn("flex-none snap-start", desktop ? "w-[210px]" : "w-[200px]")} />)}
      </div>
    </section>
  );
}

function CardBody({ card }: { card: ComingUpCard }) {
  return (
    <>
      <span className={cn("relative block flex-none overflow-hidden bg-portal-raised", FRAME_CLS.poster)}>
        <ClassPhotoImg src={card.imageUrl || null} />
      </span>
      <span className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <NewsKindChip kind={card.kind} label={card.kindLabel} />
          {card.dateLabel && <span className="text-[13px] font-semibold text-portal-soft">{card.dateLabel}</span>}
        </span>
        <span className="line-clamp-3 text-[16px] font-semibold leading-[1.25] text-white sm:text-[18px]">{card.title}</span>
        {(card.timeLabel || card.place) && (
          <span className="flex items-start gap-1.5 text-[14px] leading-[1.4] text-portal-sub">
            <MiniIcon name="pin" />
            <span>{[card.timeLabel, card.place].filter(Boolean).join(" · ")}</span>
          </span>
        )}
        {card.meta && <span className="mt-auto pt-1 text-[14px] font-semibold text-portal-sage">{card.meta}</span>}
      </span>
    </>
  );
}

/**
 * The announcement ribbon at the top of the member dashboard and the coach home: every
 * live bar item, each dismissable for this account on this device. A row with a page opens it;
 * an announcement is the text alone. A failed read shows nothing - the ribbon is an extra, and
 * the same notices reach the bell.
 */
export function NewsRibbon({ back }: { back: NewsBackState }) {
  const navigate = useNavigate();
  const { items, specials, isCoach, dismiss } = usePortalRibbon();
  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-2" role="region" aria-label="Announcements">
      {items.map((item) => {
        const urgent = ribbonIsUrgent(item);
        const href = ribbonHref(item, specials, isCoach);
        const ink = urgent ? "#f87171" : "#8db097";
        const text = (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-semibold leading-[1.35] text-white">{item.title}</span>
            {item.kind === "announcement" && item.summary && item.summary !== item.title && (
              <span className="text-[14px] leading-[1.45] text-portal-soft">{item.summary}</span>
            )}
          </span>
        );
        return (
          <div
            key={item.id}
            data-news-ribbon={item.id}
            className="flex items-center gap-1 rounded-xl border pl-3.5"
            style={{ borderColor: urgent ? "rgba(239,68,68,.45)" : "rgba(141,176,151,.35)", background: urgent ? "rgba(239,68,68,.08)" : "rgba(141,176,151,.08)" }}
          >
            <span aria-hidden className="h-2 w-2 flex-none rounded-full" style={{ background: ink }} />
            {href ? (
              <button type="button" onClick={() => navigate(href, { state: back })} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 bg-transparent py-2 pl-1.5 text-left">
                {text}
                <RowChevron />
              </button>
            ) : (
              <div className="flex min-h-12 min-w-0 flex-1 items-center py-2 pl-1.5">{text}</div>
            )}
            <button type="button" aria-label={`Dismiss: ${item.title}`} onClick={() => dismiss(item.id)} className="flex h-12 w-12 flex-none items-center justify-center bg-transparent">
              <PortalIcon name="close" size={18} color="#a6a6a6" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
