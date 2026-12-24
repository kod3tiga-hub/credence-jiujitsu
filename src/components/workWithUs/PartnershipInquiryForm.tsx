import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { AUTH_INPUT_CLS } from "@/components/shared/AuthShell";
import { Field, PhoneInput, TextArea, TextInput, useFieldId } from "@/components/register/RegisterUI";
import { PortalSelect } from "@/components/portal/PortalUI";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import { ANGLE_CLIP } from "@/components/mobile/mobileUi";
import { whatsappLink } from "@/lib/whatsapp";
import {
  EMPTY_PARTNERSHIP_INQUIRY,
  partnershipInquirySchema,
  partnershipWhatsAppText,
  type PartnershipInquiryForm as FormValues,
} from "@/lib/partnershipInquiry";
import { submitPartnershipInquiry } from "@/services/partnership/partnershipService";

/**
 * The partnership form in the Contact section of `/work-with-us`: the visitor's details are saved first, then WhatsApp opens with the same text so
 * the team can reply there. The success panel guides to the second step - tapping Send in
 * WhatsApp - and its button opens WhatsApp again if the browser blocked the automatic one.
 */
export default function PartnershipInquiryForm({
  typeOptions,
  opening,
  whatsappNumber,
  phone = false,
}: {
  /** The "Ways to partner" card titles + "Other" (`partnershipTypeOptions()`). */
  typeOptions: string[];
  /** The owner's opening line (Contact → WhatsApp message). */
  opening: string;
  /** The partnership number, else the academy's; null when neither is usable. */
  whatsappNumber: string | null;
  /** The dark phone page (`WorkWithUsPageMobile`). */
  phone?: boolean;
}) {
  const ids = {
    name: useFieldId("partner-name"),
    brand: useFieldId("partner-brand"),
    type: useFieldId("partner-type"),
    phone: useFieldId("partner-phone"),
    email: useFieldId("partner-email"),
    message: useFieldId("partner-message"),
  };
  const preview = useIsCmsPreview();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [sentUrl, setSentUrl] = useState<string | null | undefined>(undefined);

  const form = useForm<FormValues>({
    resolver: zodResolver(partnershipInquirySchema),
    defaultValues: EMPTY_PARTNERSHIP_INQUIRY,
  });
  const { errors } = form.formState;

  const save = form.handleSubmit(async (values) => {
    // Admin → Pages renders this page as its preview: nothing is sent from the editor.
    if (preview) {
      toast({ title: "Preview only", description: "Visitors send this form from the live page.", tone: "info" });
      return;
    }
    setBusy(true);
    try {
      const result = await submitPartnershipInquiry(values);
      if (!result.success) {
        toast({ title: "Not sent", description: result.error, variant: "destructive" });
        return;
      }
      const url = whatsappNumber ? whatsappLink(whatsappNumber, partnershipWhatsAppText({ opening, ...values })) : null;
      setSentUrl(url);
      // Opened automatically; a browser that blocks it still has the big button below.
      if (url) {
        const tab = window.open(url, "_blank");
        if (tab) tab.opener = null;
      }
    } finally {
      setBusy(false);
    }
  });

  /** One send at a time: a second tap while saving does nothing. */
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      await save();
    } finally {
      sending.current = false;
    }
  };

  if (sentUrl !== undefined) {
    return (
      <div role="status" className={cn("rounded-xl border border-accent/40 bg-accent/10", phone ? "p-5" : "p-8")}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-background">
          <Check className="h-5 w-5" strokeWidth={3} />
        </span>
        <h3 className={cn("mt-4 font-bold text-white", phone ? "text-[20px]" : "text-2xl")}>Almost done — one more step.</h3>
        <p className="mt-2 text-base leading-relaxed text-white/75">
          {sentUrl
            ? "Your details are saved. Tap Send in WhatsApp so our team can reply faster."
            : "Your details are saved. Our team will contact you on WhatsApp soon."}
        </p>
        {sentUrl && (
          <a
            href={sentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "mt-6 flex h-[56px] w-full items-center justify-center gap-2.5 bg-accent text-[15px] font-bold uppercase tracking-[0.12em] text-background transition-transform duration-100 ease-out active:scale-[0.97]",
              ANGLE_CLIP,
            )}
          >
            <MessageCircle className="h-5 w-5" strokeWidth={2.25} />
            Open WhatsApp
          </a>
        )}
      </div>
    );
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex flex-col gap-5" aria-label="Partnership inquiry">
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-bold uppercase tracking-[0.12em]">
        <li className="text-accent">1. Fill in the form</li>
        <li aria-hidden className="text-white/30">·</li>
        <li className="text-white/55">2. Send it on WhatsApp</li>
      </ol>

      <div className={cn("grid gap-5", !phone && "sm:grid-cols-2")}>
        <Controller
          control={form.control}
          name="name"
          render={({ field }) => (
            <Field id={ids.name} label="Name" error={errors.name?.message}>
              <TextInput id={ids.name} value={field.value} onChange={field.onChange} error={errors.name?.message} autoComplete="name" maxLength={100} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="brand"
          render={({ field }) => (
            <Field id={ids.brand} label="Brand / organisation" optional error={errors.brand?.message}>
              <TextInput id={ids.brand} value={field.value} onChange={field.onChange} error={errors.brand?.message} autoComplete="organization" maxLength={120} />
            </Field>
          )}
        />
      </div>

      <Controller
        control={form.control}
        name="partnership_type"
        render={({ field }) => (
          <Field id={ids.type} label="What would you like to partner on?" error={errors.partnership_type?.message}>
            <PortalSelect
              id={ids.type}
              value={field.value}
              onChange={field.onChange}
              options={typeOptions.map((title) => ({ value: title, label: title }))}
              placeholder="Choose one"
              className={cn(AUTH_INPUT_CLS, "w-full", errors.partnership_type && "border-portal-danger")}
              phone={phone}
            />
          </Field>
        )}
      />

      <div className={cn("grid gap-5", !phone && "sm:grid-cols-2")}>
        <Controller
          control={form.control}
          name="phone"
          render={({ field }) => (
            <Field id={ids.phone} label="WhatsApp number" error={errors.phone?.message}>
              <PhoneInput id={ids.phone} value={field.value} onChange={field.onChange} error={errors.phone?.message} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="email"
          render={({ field }) => (
            <Field id={ids.email} label="Email" optional error={errors.email?.message}>
              <TextInput id={ids.email} type="email" inputMode="email" value={field.value} onChange={field.onChange} error={errors.email?.message} autoComplete="email" maxLength={254} />
            </Field>
          )}
        />
      </div>

      <Controller
        control={form.control}
        name="message"
        render={({ field }) => (
          <Field id={ids.message} label="Message" error={errors.message?.message}>
            <TextArea id={ids.message} value={field.value} onChange={field.onChange} error={errors.message?.message} maxLength={2000} placeholder="Tell us about your brand and what you have in mind." />
          </Field>
        )}
      />

      <div className="pt-1">
        {phone ? (
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy || undefined}
            className={cn(
              "flex h-[52px] w-full items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform duration-100 ease-out active:scale-[0.97] disabled:opacity-60",
              ANGLE_CLIP,
            )}
          >
            {busy ? "Saving…" : "Continue to WhatsApp"}
            {!busy && <ArrowRight className="h-4 w-4" strokeWidth={2} />}
          </button>
        ) : (
          <CtaAngleButton text={busy ? "Saving…" : "Continue to WhatsApp"} onClick={() => void send()} />
        )}
        <p className="mt-3 text-[13px] leading-[1.5] text-white/50">
          We save your details so our team can follow up, then WhatsApp opens with your message ready to send.
        </p>
      </div>
    </form>
  );
}
