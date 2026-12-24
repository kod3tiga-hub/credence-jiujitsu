import { HelpText } from "./HelpText";

/**
 * A scripted answer: paragraphs, a bullet list (lines starting with "- ", grouped where the
 * first one appears) and numbered steps. Shared by the help panel and the User Manual.
 */
export function HelpAnswer({ lines, steps }: { lines: string[]; steps?: string[] }) {
  const bullets = lines.filter((line) => line.startsWith("- "));
  return (
    <>
      {lines.map((line, n) =>
        line.startsWith("- ") ? (
          line === bullets[0] ? (
            <ul key={n} className="list-disc space-y-1 pl-4">
              {bullets.map((b, k) => (
                <li key={k}>
                  <HelpText text={b.slice(2)} />
                </li>
              ))}
            </ul>
          ) : null
        ) : (
          <p key={n}>
            <HelpText text={line} />
          </p>
        ),
      )}
      {steps && (
        <ol className="space-y-1.5 pt-1">
          {steps.map((stepText, n) => (
            <li key={n} className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[11px] font-bold text-accent">
                {n + 1}
              </span>
              <span>
                <HelpText text={stepText} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
