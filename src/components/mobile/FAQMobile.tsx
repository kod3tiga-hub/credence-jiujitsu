import { useState } from "react";
import { Plus } from "lucide-react";
import { mobileSectionId } from "@/lib/scrollToSection";
import DOMPurify from "dompurify";
import { cn } from "@/lib/utils";
import { MobileHeading, MobileKicker } from "./mobileUi";

/** Mobile FAQ (below `lg`): numbered accordion listing every featured question. */
export default function FAQMobile({
  faqs,
  kicker,
  heading,
  headingAccent,
}: {
  faqs: { id: string; question: string; answer: string }[];
  kicker: string;
  heading: string;
  headingAccent: string;
}) {
  const [open, setOpen] = useState(0);
  const list = faqs;

  return (
    <section
      id={mobileSectionId("faq")}
      className="scroll-mt-20 border-t border-[#1f1f1f] bg-background px-5 py-16 text-white lg:hidden"
    >
      {kicker ? <MobileKicker className="mb-2.5">{kicker}</MobileKicker> : null}
      <MobileHeading text={heading} accent={headingAccent} className="mb-6" />

      <div className="border-t border-white/[0.12]">
        {list.map((faq, i) => {
          const isOpen = open === i;
          const num = String(i + 1).padStart(2, "0");
          return (
            <div key={faq.id} className="relative overflow-hidden border-b border-white/[0.12]">
              <span
                className="pointer-events-none absolute -top-px left-0 z-[2] h-[3px] bg-gradient-to-r from-accent to-transparent transition-[width] duration-500 ease-out"
                style={{ width: isOpen ? "100%" : "0%" }}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "pointer-events-none absolute -top-[18px] right-0 z-0 font-display text-[96px] font-black leading-none tracking-[-0.04em] text-accent/[0.14] transition-[opacity,transform] duration-500 ease-out",
                  isOpen ? "translate-x-0 opacity-100" : "translate-x-[26px] opacity-0",
                )}
                aria-hidden="true"
              >
                {num}
              </span>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? -1 : i)}
                aria-expanded={isOpen}
                className="relative z-[1] flex min-h-[60px] w-full items-center gap-3.5 bg-transparent py-4 text-left text-white transition-transform duration-100 active:scale-[0.985]"
              >
                <span
                  // Every number in the colour of the open one: the dimmed /55 failed contrast.
                  className="min-w-6 text-[13px] font-black tracking-[0.02em] text-accent"
                >
                  {num}
                </span>
                <span className="flex-1 text-base font-semibold leading-[1.35]">{faq.question}</span>
                <span
                  className={cn(
                    "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
                    isOpen ? "border-accent bg-accent text-background" : "border-accent/40 bg-transparent text-accent",
                  )}
                >
                  <Plus
                    className={cn("h-[15px] w-[15px] transition-transform duration-300", isOpen && "rotate-45")}
                    strokeWidth={2}
                  />
                </span>
              </button>
              <div
                className="relative z-[1] grid transition-[grid-template-rows,opacity] duration-340 ease-in-out"
                style={{ gridTemplateRows: isOpen ? "1fr" : "0fr", opacity: isOpen ? 1 : 0 }}
              >
                <div className="overflow-hidden">
                  <div
                    className={cn(
                      "pb-[18px] [&_p+p]:mt-2 pl-[38px] pr-11 text-[13px] leading-[1.8] text-white/70 transition-[opacity,transform] duration-350",
                      isOpen ? "translate-y-0 opacity-100 delay-60" : "translate-y-2.5 opacity-0",
                    )}
                    // Answers are rich text from the FAQs Manager, like the desktop FAQExplorer.
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(faq.answer || "") }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

    </section>
  );
}
