import { useEffect, useMemo, useState } from "react";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { richBodyRows } from "@/lib/richText";
import { CURRENT_TERMS_VERSION } from "@/lib/familyPolicy";
import { sha256Hex, waiverPlainText, type WaiverDocumentPart, type WaiverDocumentSection } from "@/lib/waiverText";

/** The two legal documents the sign-up links to and the waiver covers. */
export type LegalDoc = "terms" | "privacy";

export const LEGAL_DOC_SECTION: Record<LegalDoc, { slug: string; key: string; title: string }> = {
  terms: { slug: "terms", key: "terms_content", title: "Membership Terms and Conditions" },
  privacy: { slug: "privacy", key: "privacy_content", title: "Privacy Policy" },
};

/** A legal document's sections as the site shows them (CMS content, else the shipped defaults). */
export function useLegalSections(doc: LegalDoc): { sections: WaiverDocumentSection[]; isLoading: boolean } {
  const { slug, key } = LEGAL_DOC_SECTION[doc];
  const { data, isLoading } = usePageSection(slug, key);
  const defaults = getSectionDefaults(slug, key);
  const sections = richBodyRows<WaiverDocumentSection>(Array.isArray(data?.sections) ? data?.sections : defaults.sections);
  return { sections, isLoading };
}

export interface WaiverDocument {
  version: string;
  parts: WaiverDocumentPart[];
  /** The exact plain text that is signed (`waiverPlainText`). */
  text: string;
  /** Its SHA-256, null until computed or while the text loads. */
  textHash: string | null;
  isLoading: boolean;
}

/** The waiver a person signs: Membership Terms + Privacy Policy at the current version. */
export function useWaiverDocument(): WaiverDocument {
  const terms = useLegalSections("terms");
  const privacy = useLegalSections("privacy");
  const isLoading = terms.isLoading || privacy.isLoading;
  const parts = useMemo<WaiverDocumentPart[]>(
    () => [
      { title: LEGAL_DOC_SECTION.terms.title, sections: terms.sections },
      { title: LEGAL_DOC_SECTION.privacy.title, sections: privacy.sections },
    ],
    [terms.sections, privacy.sections],
  );
  const text = useMemo(() => waiverPlainText(CURRENT_TERMS_VERSION, parts), [parts]);
  const [hashed, setHashed] = useState<{ text: string; hash: string } | null>(null);
  useEffect(() => {
    if (isLoading) return;
    let live = true;
    void sha256Hex(text).then((hash) => live && setHashed({ text, hash }));
    return () => { live = false; };
  }, [text, isLoading]);
  return {
    version: CURRENT_TERMS_VERSION,
    parts,
    text,
    textHash: !isLoading && hashed?.text === text ? hashed.hash : null,
    isLoading,
  };
}
