import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { memo, useState, type CSSProperties } from "react";
import { User, Loader2, ChevronDown, Users, Signal, ArrowRight } from "lucide-react";
import { classLevelLabel } from "@/lib/classLevel";
import { Link } from "react-router-dom";
import { toCoachSlug } from "@/lib/coachPath";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { type TrainingFormat } from "@/lib/scheduleClassColors";
import { resolveCardColor, inferClassHexColors } from "@/lib/classCardColors";
import TrainingFormatBadge from "@/components/schedule/TrainingFormatBadge";
import { useAuthContext } from "@/contexts/AuthContext";
import BeltAvatar from "@/components/shared/BeltAvatar";
import { CoachChip } from "@/components/shared/CoachChip";
import { normalizeBelt } from "@/lib/beltUtils";
import { getClassPath } from "@/lib/classPath";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";

type ActionState = "membership_required" | "category_blocked";

interface CoachEntry {
  name: string;
  coachId: string;
}

interface ScheduleClassCardProps {
  id: string;
  name: string;
  classType: string;
  /** Slot-level Gi/No-Gi format - renders a chip next to the class name. */
  trainingFormat?: TrainingFormat;
  /** Per-class card colors (hex) set in the Class Manager. */
  cardDotColor?: string | null;
  cardBorderColor?: string | null;
  /** Class level (classes.skill_level) - e.g. "all-levels", "beginner" */
  skillLevel?: string | null;
  /** Who can join, from the class settings: "Ages 6–15 · Girls only" (null = no limit, nothing drawn). */
  joinLabel?: string | null;
  timeSlot: string;
  /** Primary instructor name - used as fallback when coaches array is not provided */
  instructorName: string;
  spotsLeft: number | null;
  isFull: boolean;
  isBooked: boolean;
  bookingId?: string;
  isLoading: boolean;
  onBook: () => void;
  onCancel: () => void;
  compact?: boolean;
  bookingDate?: string;
  actionState?: ActionState;
  blockedLabel?: string;
  membershipRequiredHref?: string;
  readOnly?: boolean;
  classId?: string;
  coachId?: string | null;
  /** When provided, renders each coach as its own linked name instead of the single instructorName */
  coaches?: CoachEntry[];
  /** A special class replaces how this session reads (src/lib/specialClasses.ts). */
  isSpecial?: boolean;
  /** The event's own name for itself, e.g. "Class Takeover" or "Seminar". */
  specialLabel?: string;
  specialTitle?: string;
  specialCoach?: string;
  bookedCount?: number;
  canViewBookers?: boolean;
}

type Booker = {
  user_id: string;
  user_full_name: string | null;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  /** Server-side flag from `get_class_bookers` - this partner also coaches here. */
  is_coach?: boolean | null;
};

function ScheduleClassCard({
  id, name, classType, trainingFormat, cardDotColor, cardBorderColor, skillLevel, joinLabel, timeSlot, instructorName,
  spotsLeft, isFull, isBooked, isLoading,
  onBook, onCancel, compact = false, bookingDate,
  actionState, blockedLabel, membershipRequiredHref, readOnly = false,
  classId, coachId, coaches,
  isSpecial = false, specialLabel, specialTitle, specialCoach,
  bookedCount = 0, canViewBookers = false,
}: ScheduleClassCardProps) {
  const { user } = useAuthContext();
  const isGuest = !user;
  // A special class opens the homepage Special Classes section (poster, details), the same
  // way the announcement bar and the header's Classes menu do.
  const { go: viewSpecialClass } = useViewSpecialClass();

  const displayName = isSpecial && specialTitle ? specialTitle : name;
  const displayInstructor = isSpecial && specialCoach ? specialCoach : instructorName;
  const displayTime = timeSlot;
  const coachPath = toCoachSlug(displayInstructor);

  const SPECIAL_COLOR = "#f97316"; // orange-500
  const fallbackColors = inferClassHexColors(classType, name);
  // Per-class colour is a thin left stripe. `cardBorderColor` is still accepted but not drawn.
  const stripeColor = isSpecial ? SPECIAL_COLOR : resolveCardColor(cardDotColor, fallbackColors.dot);
  void cardBorderColor;
  // The hover outline takes the class colour instead of the site sage.
  const classColorVar = { "--class-color": stripeColor } as CSSProperties;
  const [showBookers, setShowBookers] = useState(false);
  const [bookers, setBookers] = useState<Booker[]>([]);
  const [loadingBookers, setLoadingBookers] = useState(false);

  const renderAction = () => {
    if (readOnly) return null;

    if (actionState === "category_blocked") {
      return (
        <Badge
          variant="outline"
          className={cn(
            "border-border/70 bg-muted/30 text-muted-foreground font-semibold uppercase tracking-wide",
            compact ? "text-[10px] px-2 py-1" : "text-xs px-3 py-1.5"
          )}
        >
          {blockedLabel || "Restricted"}
        </Badge>
      );
    }

    if (actionState === "membership_required") {
      return (
        <Button
          size="sm"
          variant="outline"
          className={cn(
            compact
              ? "border-border/70 text-muted-foreground hover:bg-muted/30 text-[10px] h-6 px-2 rounded-lg font-semibold uppercase tracking-wide shrink-0"
              : "border-border/70 text-muted-foreground hover:bg-muted/30 text-xs h-8 rounded-xl"
          )}
          asChild
        >
          <Link to={membershipRequiredHref || "/pricing"}>Membership Required</Link>
        </Button>
      );
    }

    if (isBooked) {
      return (
        <Button
          size="sm"
          variant="outline"
          className={cn(
            compact
              ? "border-accent/60 text-accent hover:bg-accent/10 text-[10px] h-6 px-2 rounded-lg font-semibold uppercase tracking-wide shrink-0"
              : "border-accent text-accent hover:bg-accent/10 text-xs h-8 rounded-xl"
          )}
          disabled={isLoading}
          onClick={onCancel}
        >
          {isLoading ? <Loader2 className={cn(compact ? "w-3 h-3" : "w-3 h-3", "animate-spin")} /> : compact ? "Cancel" : "Booked ✓ Cancel"}
        </Button>
      );
    }

    return (
      <Button
        size="sm"
        className={cn(
          compact
            ? "bg-accent/80 text-accent-foreground hover:bg-accent text-[10px] h-6 px-2 rounded-lg font-semibold uppercase tracking-wide shrink-0"
            : "bg-accent text-accent-foreground hover:bg-accent/90 text-xs h-8 rounded-xl"
        )}
        disabled={isFull || isLoading}
        onClick={onBook}
      >
        {isLoading ? (
          <Loader2 className={cn(compact ? "w-3 h-3" : "w-3 h-3", "animate-spin")} />
        ) : isFull ? (
          "Full"
        ) : (
          compact ? "Book" : "Book Now"
        )}
      </Button>
    );
  };

  const toggleBookers = async () => {
    if (showBookers) { setShowBookers(false); return; }
    if (!bookingDate) return;
    setLoadingBookers(true);
    try {
      if (!isGuest && canViewBookers && classId) {
        const { data } = await supabase.rpc("get_class_bookers", {
          p_class_id: classId,
          p_booking_date: bookingDate,
        });
        setBookers((data as Booker[]) || []);
      }
    } catch { setBookers([]); }
    finally { setLoadingBookers(false); setShowBookers(true); }
  };

  if (compact) {
    return (
      <div className="group relative overflow-hidden rounded-lg border border-border bg-card px-2.5 py-1.5 pl-3 transition-all duration-200 hover:[border-color:color-mix(in_srgb,var(--class-color)_60%,transparent)]" style={classColorVar}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: stripeColor }} />
        <div className="flex items-start justify-between gap-2 mb-0.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="shrink-0 font-display text-xs font-black tabular-nums leading-none" style={{ color: stripeColor }}>{displayTime}</span>
            {isSpecial ? (
              <button type="button" onClick={viewSpecialClass} className="text-left text-xs font-bold text-foreground leading-tight break-words hover:text-orange-400 underline-offset-2 hover:underline transition-colors">{displayName}</button>
            ) : classId ? (
              <Link to={getClassPath(classId)} className="text-xs font-bold text-foreground leading-tight break-words hover:text-accent underline-offset-2 hover:underline transition-colors">{displayName}</Link>
            ) : (
              <span className="text-xs font-bold text-foreground leading-tight break-words">{displayName}</span>
            )}
            {!isSpecial && <TrainingFormatBadge format={trainingFormat ?? null} />}
            {isSpecial && (
              <span className={cn("shrink-0 text-[9px] font-semibold uppercase tracking-wide rounded px-1 py-0.5 leading-none", SPECIAL_CLASS_TAG_CLS)}>{specialLabel || "Special Class"}</span>
            )}
          </div>
          {renderAction()}
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-foreground/70 text-[11px] leading-tight">
          <User className="w-3 h-3 shrink-0" />
          {isSpecial && specialCoach ? (
            <span className="break-words">{specialCoach}</span>
          ) : coaches && coaches.length > 0 ? (
            coaches.length <= 2 ? (
              <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
                {coaches.map((c, i) => (
                  <span key={c.coachId} className="flex items-center gap-0.5">
                    {i > 0 && <span className="text-foreground/40 mx-0.5">·</span>}
                    <Link to={`/coaches/${toCoachSlug(c.name)}`} className="hover:text-accent underline-offset-2 hover:underline transition-colors break-words">{c.name}</Link>
                  </span>
                ))}
              </span>
            ) : (
              <span className="flex items-center gap-1 min-w-0">
                <Link to={`/coaches/${toCoachSlug(coaches[0].name)}`} className="hover:text-accent hover:underline underline-offset-2 transition-colors break-words">{coaches[0].name}</Link>
                <span className="text-[10px] bg-muted rounded px-1 shrink-0">+{coaches.length - 1}</span>
              </span>
            )
          ) : coachPath ? (
            <Link to={`/coaches/${coachPath}`} className="break-words hover:text-accent underline-offset-2 hover:underline transition-colors">{displayInstructor}</Link>
          ) : (
            <span className="break-words">{displayInstructor}</span>
          )}
        </div>
        {(skillLevel || joinLabel || (spotsLeft !== null && !isFull)) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0 mt-0.5 leading-tight">
            {skillLevel && (
              <span className="inline-flex items-center gap-1 text-[10px] text-foreground/60">
                <Signal className="w-2.5 h-2.5 shrink-0" />{classLevelLabel(skillLevel)}
              </span>
            )}
            {joinLabel && <span className="text-[10px] text-foreground/60">{joinLabel}</span>}
            {spotsLeft !== null && !isFull && (
              <span className="text-[10px] text-foreground/60">{spotsLeft} spots left</span>
            )}
          </div>
        )}
        {isSpecial && (
          <button
            type="button"
            onClick={viewSpecialClass}
            className="group/special mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-orange-400 transition-colors hover:text-orange-300"
          >
            View special class
            <ArrowRight className="h-2.5 w-2.5 transition-transform duration-200 group-hover/special:translate-x-0.5" />
          </button>
        )}
      </div>
    );
  }

  // Daily view: horizontal card
  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 pl-6 transition-all duration-200 hover:[border-color:color-mix(in_srgb,var(--class-color)_60%,transparent)] hover:-translate-y-0.5 sm:p-6 sm:pl-7" style={classColorVar}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: stripeColor }} />
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2 flex-wrap">
            <span className="font-display text-2xl font-black tabular-nums leading-none" style={{ color: stripeColor }}>{displayTime}</span>
            {isSpecial ? (
              <button type="button" onClick={viewSpecialClass} className="text-left font-bold text-foreground text-lg break-words hover:text-orange-400 underline-offset-2 hover:underline transition-colors">
                {displayName}
              </button>
            ) : classId ? (
              <Link to={getClassPath(classId)} className="font-bold text-foreground text-lg break-words hover:text-accent underline-offset-2 hover:underline transition-colors">
                {displayName}
              </Link>
            ) : (
              <span className="font-bold text-foreground text-lg break-words">{displayName}</span>
            )}
            {!isSpecial && <TrainingFormatBadge format={trainingFormat ?? null} className="text-[10px] px-2 py-0.5" />}
            {isSpecial && (
              <span className={cn("text-[11px] font-semibold uppercase tracking-wide rounded px-2 py-0.5 leading-none", SPECIAL_CLASS_TAG_CLS)}>{specialLabel || "Special Class"}</span>
            )}
          </div>
          <div className="flex items-center gap-4 text-foreground/70 flex-wrap">
            <span className="flex items-center gap-1.5 text-sm flex-wrap">
              <User className="w-4 h-4 shrink-0" />
              {isSpecial && specialCoach ? (
                <span>{specialCoach}</span>
              ) : coaches && coaches.length > 0 ? (
                coaches.map((c, i) => (
                  <span key={c.coachId} className="flex items-center gap-0.5">
                    {i > 0 && <span className="text-foreground/40 mr-0.5">·</span>}
                    <Link to={`/coaches/${toCoachSlug(c.name)}`} className="hover:text-accent underline-offset-2 hover:underline transition-colors">{c.name}</Link>
                  </span>
                ))
              ) : coachPath ? (
                <Link to={`/coaches/${coachPath}`} className="hover:text-accent underline-offset-2 hover:underline transition-colors">{displayInstructor}</Link>
              ) : (
                displayInstructor
              )}
              {(!isSpecial || !specialCoach) && (!coaches || coaches.length === 0) && !instructorName && (
                <span className="text-muted-foreground/50 italic">No coach assigned</span>
              )}
            </span>
            {skillLevel && (
              <span className="flex items-center gap-1.5 text-sm">
                <Signal className="w-4 h-4 shrink-0" /> {classLevelLabel(skillLevel)}
              </span>
            )}
            {joinLabel && <span className="flex items-center gap-1.5 text-sm">{joinLabel}</span>}
          </div>
          {spotsLeft !== null && (
            <span className={cn("text-sm mt-3 block", isFull ? "text-destructive" : "text-foreground/65")}>
              {isFull ? "Class is full" : `${spotsLeft} spot${spotsLeft !== 1 ? "s" : ""} remaining`}
            </span>
          )}
          {isSpecial && (
            <button
              type="button"
              onClick={viewSpecialClass}
              className="group/special mt-3 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-orange-400 transition-colors hover:text-orange-300"
            >
              View special class
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/special:translate-x-1" />
            </button>
          )}
        </div>
        <div className="shrink-0 flex items-center gap-2">
          {bookingDate && (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-foreground text-xs h-8 px-2 rounded-xl"
              onClick={toggleBookers}
              aria-label="Training partners"
              aria-expanded={showBookers}
            >
              <Users className="w-3.5 h-3.5 mr-1" />
              <ChevronDown className={cn("w-3 h-3 transition-transform", showBookers && "rotate-180")} />
            </Button>
          )}
          {renderAction()}
        </div>
      </div>

      {/* Bookers dropdown */}
      {showBookers && (
        <div className="mt-3 pt-3 border-t border-border">
          {isGuest ? (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-muted-foreground">
                {bookedCount} training partner{bookedCount === 1 ? "" : "s"} booked
              </p>
              <Button asChild size="sm" variant="outline"
                className="w-full rounded-xl border-accent/40 text-accent hover:bg-accent hover:border-accent hover:text-black">
                <Link to="/auth?returnTo=/schedule">Log in to see your training partners</Link>
              </Button>
            </div>
          ) : !canViewBookers ? (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-muted-foreground">
                Get a membership to see your training partners.
              </p>
              <Button asChild size="sm" variant="outline"
                className="w-full rounded-xl border-accent/40 text-accent hover:bg-accent hover:border-accent hover:text-black">
                <Link to="/pricing">View membership plans</Link>
              </Button>
            </div>
          ) : loadingBookers ? (
            <div className="space-y-2 animate-pulse" aria-busy="true" aria-label="Loading">
              <div className="h-3 w-3/4 rounded bg-muted/30" />
              <div className="h-3 w-1/2 rounded bg-muted/30" />
            </div>
          ) : bookers.length === 0 ? (
            <p className="text-xs text-muted-foreground">No one has booked yet — be the first.</p>
          ) : (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground mb-2">
                {bookers.length} training partner{bookers.length === 1 ? "" : "s"} booked
              </p>
              {bookers.map((b) => {
                const belt = normalizeBelt(b.belt_rank);
                return (
                  <div key={b.user_id} className="flex items-center gap-2.5 py-1">
                    <div className="relative">
                      <BeltAvatar
                        size="sm"
                        borderFromBelt
                        beltRank={belt}
                        stripes={b.belt_stripes ?? 0}
                        imageUrl={b.profile_photo_url ?? undefined}
                        name={b.user_full_name ?? undefined}
                      />
                      <span
                        aria-hidden
                        className="absolute bottom-0 right-1/4 w-3 h-1 rounded-sm bg-black border border-white/20 shadow-sm"
                      />
                    </div>
                    <span className="text-sm text-foreground">{b.user_full_name || "Anonymous"}</span>
                    {b.is_coach && <CoachChip />}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function areEqual(prev: ScheduleClassCardProps, next: ScheduleClassCardProps) {
  const coachesEqual =
    prev.coaches?.length === next.coaches?.length &&
    (prev.coaches ?? []).every((c, i) => c.coachId === next.coaches?.[i]?.coachId);
  return (
    prev.id === next.id &&
    prev.name === next.name &&
    prev.classType === next.classType &&
    prev.trainingFormat === next.trainingFormat &&
    prev.cardDotColor === next.cardDotColor &&
    prev.cardBorderColor === next.cardBorderColor &&
    prev.skillLevel === next.skillLevel &&
    prev.joinLabel === next.joinLabel &&
    prev.timeSlot === next.timeSlot &&
    prev.instructorName === next.instructorName &&
    prev.spotsLeft === next.spotsLeft &&
    prev.isFull === next.isFull &&
    prev.isBooked === next.isBooked &&
    prev.bookingId === next.bookingId &&
    prev.isLoading === next.isLoading &&
    prev.compact === next.compact &&
    prev.bookingDate === next.bookingDate &&
    prev.actionState === next.actionState &&
    prev.blockedLabel === next.blockedLabel &&
    prev.membershipRequiredHref === next.membershipRequiredHref &&
    prev.readOnly === next.readOnly &&
    prev.classId === next.classId &&
    prev.coachId === next.coachId &&
    coachesEqual &&
    prev.isSpecial === next.isSpecial &&
    prev.specialLabel === next.specialLabel &&
    prev.specialTitle === next.specialTitle &&
    prev.specialCoach === next.specialCoach &&
    prev.bookedCount === next.bookedCount &&
    prev.canViewBookers === next.canViewBookers
  );
}

export default memo(ScheduleClassCard, areEqual);
