import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import { RichText } from "@/components/shared/RichText";
import { richBodyRows } from "@/lib/richText";
import { LegalClause, LegalPage } from "@/components/shared/LegalPage";
import { LEGAL_BODY_CLS, LEGAL_HEADING_CLS, legalClauseId } from "@/lib/legalPage";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";

type PolicySection = {
  heading: string;
  content: string;
};

export default function CookiePolicy() {
  const { data } = usePageSection("cookie-policy", "content");
  const defaults = getSectionDefaults("cookie-policy", "content");
  const content = { ...defaults, ...(data || {}) };
  // A clause still saved as plain text (and bullets) is converted on read.
  const sections: PolicySection[] = richBodyRows<PolicySection>(Array.isArray(data?.sections) ? data?.sections : defaults.sections);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Cookie Policy | Credence Jiu Jitsu</title>
        <meta name="description" content="How Credence Jiu Jitsu uses cookies and browser storage on its website and member portal." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/cookie-policy" />
      </Helmet>
      <main data-cms-section="content">
        <LegalPage
          title={
            <>
              <span className="text-white" data-cms-section="content" data-cms-field="title_line_1">{content.title_line_1}</span>{" "}
              <span className="text-accent" data-cms-section="content" data-cms-field="title_line_2">{content.title_line_2}</span>
            </>
          }
          meta={<>Last updated: {new Date(content.last_updated).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</>}
          toc={sections.map((s, i) => ({ id: legalClauseId(i), label: s.heading }))}
        >
          {sections.map((section, index) => (
            <LegalClause key={`${section.heading}-${index}`} id={legalClauseId(index)}>
              <h2 data-cms-section="content" data-cms-field={`sections.${index}.heading`} className={LEGAL_HEADING_CLS}>{section.heading}</h2>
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
