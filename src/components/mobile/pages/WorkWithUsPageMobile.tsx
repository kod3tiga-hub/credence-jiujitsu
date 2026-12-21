import { ArrowRight, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { getOptimizedImageUrl, logoImage, showOriginalImage } from "@/lib/imageDelivery";
import { mobileSectionId } from "@/lib/scrollToSection";
import type { WorkWithUsContent } from "@/lib/workWithUs";
import { ANGLE_CLIP, MobileHeading, MobileKicker, MobilePhotoHero } from "../mobileUi";
import PartnershipInquiryForm from "@/components/workWithUs/PartnershipInquiryForm";

/**
 * Mobile `/work-with-us` (below `lg`): the same sections as the desktop page, from the same
 * `workWithUsContent()` rows, in the dark mobile style. The page ends at Contact, like the other
 * mobile interior pages (no closing band).
 */
export default function WorkWithUsPageMobile({
  hero,
  content,
  onPartner,
}: {
  hero: { image: string; heading?: string; accent?: string; subtitle?: string; buttonText?: string };
  content: WorkWithUsContent;
  onPartner: () => void;
}) {
  const { audience, ways, proof, steps, contact } = content;
  const buttonCls = cn(
    "flex h-[52px] w-full items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform duration-100 ease-out active:scale-[0.97]",
    ANGLE_CLIP,
  );

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePhotoHero image={hero.image} heading={hero.heading} accent={hero.accent} subtitle={hero.subtitle} />
      {hero.buttonText ? (
        <div className="px-5 pb-2">
          <button type="button" onClick={onPartner} className={buttonCls}>
            {hero.buttonText}
            <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      ) : null}

      {audience.items.length > 0 ? (
        <section className="px-5 pt-10">
          <MobileKicker>{audience.kicker}</MobileKicker>
          <MobileHeading text={audience.heading} className="mt-3" />
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#262626] bg-[#262626]">
            {audience.items.map((item) => (
              <div key={item.index} className="bg-[#121212] px-4 py-5">
                <dt className="sr-only">{item.label}</dt>
                <dd className="font-display text-[32px] font-black leading-none tabular-nums">{item.value}</dd>
                <dd className="mt-2 text-[11px] uppercase tracking-[0.14em] text-white/55">{item.label}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {ways.items.length > 0 ? (
        <section className="px-5 pt-12">
          <MobileKicker>{ways.kicker}</MobileKicker>
          <MobileHeading text={ways.heading} className="mt-3" />
          <div className="mt-5 border-t border-[#262626]">
            {ways.items.map((card) => (
              <div key={card.index} className="border-b border-[#262626] py-[18px]">
                <p className="text-base font-black uppercase">{card.title}</p>
                {card.description ? <p className="mt-1.5 text-[13px] leading-[1.55] text-white/65">{card.description}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {proof.photos.length > 0 || proof.partners.length > 0 ? (
        <section className="pt-12">
          <div className="px-5">
            <MobileKicker>{proof.kicker}</MobileKicker>
            <MobileHeading text={proof.heading} className="mt-3" />
          </div>
          {proof.photos.length > 0 ? (
            <div className="mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
              {proof.photos.map((photo) => (
                <figure key={photo.index} className="w-[78%] shrink-0 snap-start">
                  {/* Not a photo frame from IMAGE_SPECS: event photos are picked Free, so the tile crops them. */}
                  <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#121212]">
                    <img
                      src={getOptimizedImageUrl(photo.imageUrl, { width: 640, quality: 80, format: "webp" })}
                      alt={photo.caption || "Credence Jiu Jitsu event"}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  {photo.caption ? <figcaption className="mt-2 text-[11px] uppercase tracking-[0.12em] text-white/55">{photo.caption}</figcaption> : null}
                </figure>
              ))}
            </div>
          ) : null}
          {proof.partners.length > 0 ? (
            <div className="mt-8 px-5">
              {proof.partners_heading ? <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">{proof.partners_heading}</p> : null}
              <ul className="grid grid-cols-3 gap-2">
                {proof.partners.map((partner) => {
                  const logo = <img {...logoImage(partner.logoUrl, 48)} onError={(e) => showOriginalImage(e.currentTarget, partner.logoUrl)} alt={partner.name} loading="lazy" decoding="async" className="max-h-12 w-auto max-w-full object-contain" />;
                  return (
                    <li key={partner.index} className="flex h-20 items-center justify-center rounded-xl border border-[#262626] bg-[#121212] p-3">
                      {partner.linkUrl ? (
                        <a href={partner.linkUrl} target="_blank" rel="noopener noreferrer" className="flex h-full w-full items-center justify-center">
                          {logo}
                        </a>
                      ) : (
                        logo
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {steps.items.length > 0 ? (
        <section className="px-5 pt-12">
          <MobileKicker>{steps.kicker}</MobileKicker>
          <MobileHeading text={steps.heading} className="mt-3" />
          <ol className="mt-5 flex flex-col gap-3">
            {steps.items.map((step, i) => (
              <li key={step.index} className="flex gap-4 rounded-xl border border-[#262626] bg-[#121212] p-4">
                <span className="font-display text-[28px] font-black leading-none text-accent tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="text-base font-black uppercase">{step.title}</p>
                  {step.description ? <p className="mt-1 text-[13px] leading-[1.55] text-white/65">{step.description}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section id={mobileSectionId("contact")} className="scroll-mt-20 px-5 pb-16 pt-12">
        <div className="rounded-xl border border-[#262626] bg-[#121212] p-5">
          <MobileKicker>{contact.kicker}</MobileKicker>
          <MobileHeading text={contact.heading} className="mt-3" />
          {contact.text ? <p className="mt-3 text-base leading-[1.6] text-white/70">{contact.text}</p> : null}
          <div className="mt-6">
            <PartnershipInquiryForm
              typeOptions={contact.typeOptions}
              opening={contact.whatsappOpening}
              whatsappNumber={contact.whatsappNumber}
              phone
            />
          </div>
          {/* A quick question without the form: the form is the main way in. */}
          {contact.whatsappUrl ? (
            <a
              href={contact.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 flex min-h-[44px] items-center justify-center gap-2 border border-white/20 text-[13px] font-bold uppercase tracking-[0.1em] text-white"
            >
              {contact.whatsapp_button_text}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </a>
          ) : null}
          {contact.mediaKitUrl ? (
            <a
              href={contact.mediaKitUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex min-h-[44px] items-center justify-center gap-2 text-[13px] font-bold uppercase tracking-[0.1em] text-accent"
            >
              <Download className="h-4 w-4" />
              {contact.media_kit_text}
            </a>
          ) : null}
        </div>
      </section>
    </div>
  );
}
