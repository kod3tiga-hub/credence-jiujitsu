import { useEffect, useRef, useState } from "react";
import { ListVideo, Maximize2, Minimize2, PanelRightClose, PlayCircle, X } from "lucide-react";
import { FORM_LABEL_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type Chapter = { title: string; at: number };

/**
 * A how-to video for an admin page, served from public/guide/videos/. Nothing is downloaded
 * until it is played.
 *
 * With `chapters`, the player is the video and a list of timestamps that jump to each part (no
 * description on screen) - also in full screen: **Full screen**
 * (or a double-click on the video) puts the whole player in full screen with the chapter list
 * beside the video. The browser's own full-screen button is hidden, because native video
 * full screen cannot show anything but the video. `layout="side"` (a wide page - the User Manual)
 * keeps the chapter list to the right of the video from `lg` up; the narrow help panel stacks it.
 */
export function TutorialVideo({
  name,
  label,
  chapters,
  layout = "stacked",
}: {
  name: string;
  label: string;
  chapters?: Chapter[];
  layout?: "stacked" | "side";
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(0);
  const [full, setFull] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const current = chapters ? chapters.reduce((k, c, i) => (now >= c.at - 0.25 ? i : k), 0) : -1;
  const side = layout === "side" && !!chapters?.length;

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Keep the playing chapter in view in a scrolling list (full screen, or beside the video).
  useEffect(() => {
    if (!full && !side) return;
    listRef.current?.querySelector<HTMLElement>(`[data-chapter="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, full, side]);

  const jump = (at: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = at;
    void v.play().catch(() => undefined);
  };

  const toggleFull = () => {
    const shell = shellRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (shell?.requestFullscreen) {
      setListOpen(true);
      void shell.requestFullscreen().catch(() => undefined);
    } else {
      // iPhone Safari: only the video itself can go full screen (no chapter list there).
      video?.webkitEnterFullscreen?.();
    }
  };

  // With chapters the player is only the video and its timestamps: the description is the
  // video's accessible name, not text on screen, so it does not outweigh the chapter list.
  const chaptersHeader = (
    <div className="flex items-center gap-3">
      <p className={cn(FORM_LABEL_CLS, "min-w-0 flex-1")}>Chapters</p>
      <button
        type="button"
        onClick={toggleFull}
        className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent/10 hover:text-foreground"
      >
        <Maximize2 className="h-3.5 w-3.5 text-accent" /> Full screen
      </button>
    </div>
  );

  const chapterList = chapters && chapters.length > 0 && (
    <ol ref={listRef} className={cn("space-y-0.5", full && "min-h-0 flex-1 overflow-y-auto pr-1", side && !full && "lg:absolute lg:inset-x-0 lg:bottom-0 lg:top-9 lg:overflow-y-auto lg:pr-1")}>
      {chapters.map((c, i) => (
        <li key={c.at}>
          <button
            type="button"
            data-chapter={i}
            onClick={() => jump(c.at)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent/10",
              full ? "py-2.5 text-sm" : "text-xs",
              i === current ? "bg-accent/10 text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="w-9 shrink-0 font-semibold tabular-nums text-accent">{clock(c.at)}</span>
            <span className="min-w-0 flex-1">{i + 1}. {c.title}</span>
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <div
      ref={shellRef}
      className={cn(
        full ? "flex h-full w-full bg-black text-foreground" : "rounded-xl border border-border bg-card p-3",
        !full && (side ? "space-y-2 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-4 lg:space-y-0" : "space-y-2"),
      )}
    >
      <div className={cn("relative", full && "min-w-0 flex-1", side && !full && "min-w-0")}>
        <video
          ref={videoRef}
          key={name}
          className={cn("bg-black", full ? "h-full w-full object-contain" : "aspect-video w-full rounded-lg")}
          src={`/guide/videos/${name}.mp4`}
          poster={`/guide/videos/${name}.jpg`}
          controls
          controlsList={chapters ? "nofullscreen" : undefined}
          preload={chapters ? "metadata" : "none"}
          playsInline
          aria-label={label}
          onDoubleClick={chapters ? toggleFull : undefined}
          onTimeUpdate={chapters ? (e) => setNow(e.currentTarget.currentTime) : undefined}
        />
        {full && !listOpen && (
          <button
            type="button"
            onClick={() => setListOpen(true)}
            className="absolute right-4 top-4 flex items-center gap-2 rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-sm font-semibold text-white backdrop-blur hover:border-accent/60"
          >
            <ListVideo className="h-4 w-4 text-accent" /> Chapters
          </button>
        )}
      </div>

      {full ? (
        listOpen && (
          <aside className="flex w-[320px] shrink-0 flex-col gap-3 border-l border-white/10 bg-card p-4">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-sm font-semibold text-foreground">Chapters</p>
              <button type="button" onClick={() => setListOpen(false)} aria-label="Hide chapters" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground">
                <PanelRightClose className="h-4 w-4" />
              </button>
              <button type="button" onClick={toggleFull} aria-label="Exit full screen" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground">
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
            {chapterList}
          </aside>
        )
      ) : side ? (
        <div className="relative space-y-1.5 lg:space-y-0">
          <div className="lg:mb-1.5">{chaptersHeader}</div>
          {chapterList}
        </div>
      ) : chapters?.length ? (
        <>
          {chaptersHeader}
          {chapterList}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{label}</p>
      )}
    </div>
  );
}

/** The header-row toggle that shows or hides a TutorialVideo. */
export function TutorialVideoToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="rounded-xl bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent/50 transition-colors flex items-center gap-1.5 shrink-0"
    >
      {open ? <X className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5 text-accent" />}
      {open ? "Hide tutorial" : "Watch tutorial"}
    </button>
  );
}
