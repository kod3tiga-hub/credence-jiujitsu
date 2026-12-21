import { Helmet } from "react-helmet-async";
import { PublicPageLoading } from "@/components/shared/PublicPageLoading";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import Footer from "@/components/Footer";
import { RichText } from "@/components/shared/RichText";
import { richBodyRows } from "@/lib/richText";
import { LegalClause, LegalPage } from "@/components/shared/LegalPage";
import { LEGAL_BODY_CLS, LEGAL_HEADING_CLS, legalClauseId } from "@/lib/legalPage";

interface Section {
  heading: string;
  content: string;
}

// Reads through usePageSection (not a one-off Supabase query) so the Pages editor's
// live preview - which mirrors edits into the ["page-section", slug, key] cache -
// updates as the admin types.
export default function TermsOfService() {
  const { data, isLoading } = usePageSection("terms", "terms_content");

  const defaults = getSectionDefaults("terms", "terms_content");
  const content = { ...defaults, ...(data || {}) };
  // A clause still saved as plain text is converted on read.
  const sections: Section[] = richBodyRows<Section>(Array.isArray(data?.sections) ? data?.sections : defaults.sections);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <PublicPageLoading />
      </div>
    );
  }

  const lastUpdated = content.last_updated
    ? new Date(content.last_updated).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : "";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Terms of Service | Credence Jiu Jitsu</title>
        <meta name="description" content="Read the Terms of Service for Credence Jiu Jitsu academy memberships, classes, and facilities." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/terms" />
      </Helmet>
      <main data-cms-section="terms_content">
        <LegalPage
          title={
            <>
              <span className="text-white" data-cms-section="terms_content" data-cms-field="heading_1">
                {content.heading_1}
              </span>{" "}
              <span className="text-accent" data-cms-section="terms_content" data-cms-field="heading_2">
                {content.heading_2}
              </span>
            </>
          }
          meta={
            <>
              <span data-cms-section="terms_content" data-cms-field="last_updated_label">
                {content.last_updated_label}
              </span>{" "}
              {lastUpdated}
            </>
          }
          toc={sections.map((s, i) => ({ id: legalClauseId(i), label: s.heading }))}
        >
          {sections.map((section, i) => (
            <LegalClause key={i} id={legalClauseId(i)}>
              <h2 data-cms-section="terms_content" data-cms-field={`sections.${i}.heading`} className={LEGAL_HEADING_CLS}>{section.heading}</h2>
              {/* Rich text: edited in the Pages side panel, not on the preview. */}
              <RichText html={section.content} className={LEGAL_BODY_CLS} />
            </LegalClause>
          ))}
        </LegalPage>
      </main>
      <Footer />
    </div>
  );
}
