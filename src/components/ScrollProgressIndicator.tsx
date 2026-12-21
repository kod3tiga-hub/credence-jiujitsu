import { PointerEvent, useEffect, useRef, useState } from "react";

const INDICATOR_H = 52;

export default function ScrollProgressIndicator() {
  const [indicatorTop, setIndicatorTop] = useState(0);
  const [progress, setProgress] = useState(0);
  const draggingRef = useRef(false);
  const dragOffsetRef = useRef(INDICATOR_H / 2);

  useEffect(() => {
    const onScroll = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const nextProgress = maxScroll > 0 ? window.scrollY / maxScroll : 0;
      setProgress(nextProgress);
      setIndicatorTop(nextProgress * (window.innerHeight - INDICATOR_H));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollToPointer = (clientY: number, offsetY = INDICATOR_H / 2) => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) return;

    const trackHeight = Math.max(1, window.innerHeight - INDICATOR_H);
    const clampedTop = Math.min(Math.max(clientY - offsetY, 0), trackHeight);
    const nextProgress = clampedTop / trackHeight;

    setProgress(nextProgress);
    setIndicatorTop(clampedTop);
    window.scrollTo({
      top: nextProgress * maxScroll,
      behavior: "auto",
    });
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);

    const clickedInsideThumb =
      event.clientY >= indicatorTop && event.clientY <= indicatorTop + INDICATOR_H;

    dragOffsetRef.current = clickedInsideThumb
      ? event.clientY - indicatorTop
      : INDICATOR_H / 2;

    scrollToPointer(event.clientY, dragOffsetRef.current);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    scrollToPointer(event.clientY, dragOffsetRef.current);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div
      className="fixed right-0 top-0 z-[60] h-screen w-6 cursor-ns-resize touch-none"
      role="scrollbar"
      aria-label="Page scroll"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <div className="absolute right-0 top-0 h-full w-[2px] bg-white/[0.06]" />
      <div
        className="absolute right-0 w-[2px] rounded-full transition-[width,background-color] duration-75 hover:w-[4px]"
        style={{
          height: `${INDICATOR_H}px`,
          transform: `translateY(${indicatorTop}px)`,
          background: "hsl(138 18% 62%)",
          willChange: "transform",
        }}
      />
    </div>
  );
}
