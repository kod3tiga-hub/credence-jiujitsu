import { Helmet } from "react-helmet-async";
import { Users, ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { RichText } from "@/components/shared/RichText";
import { richBodyRows } from "@/lib/richText";

type GuidelineSection = {
  title: string;
  intro?: string;
  content: string;
};


export default function CommunityGuidelines() {
  const navigate = useNavigate();
  const { data } = usePageSection("community-guidelines", "content");
  const defaults = getSectionDefaults("community-guidelines", "content");
  const content = { ...defaults, ...(data || {}) };
  // A guideline still saved with plain bullets is converted on read.
  const sections: GuidelineSection[] = richBodyRows<GuidelineSection>(Array.isArray(data?.sections) ? data?.sections : defaults.sections);
  const consequences: string[] = Array.isArray(data?.consequences) ? data.consequences : defaults.consequences;
  const reportingItems: string[] = Array.isArray(data?.reporting_items) ? data.reporting_items : defaults.reporting_items;

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Community Guidelines | Credence Jiu Jitsu</title>
        <meta name="description" content="The Credence Jiu Jitsu community guidelines for training conduct, respect, and mat etiquette." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/community-guidelines" />
      </Helmet>
      <div className="container-custom py-12">
        <div className="mx-auto max-w-4xl" data-cms-section="content">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-muted-foreground hover:text-accent transition-colors mb-8"
          >
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back</span>
          </button>

          <div className="text-center mb-12">
            <Users className="w-16 h-16 mx-auto mb-4 text-accent" />
            <h1 className="text-5xl font-black tracking-wider mb-4">
              <span className="text-primary" data-cms-section="content" data-cms-field="title_line_1">{content.title_line_1}</span>{" "}
              <span className="text-accent-ink" data-cms-section="content" data-cms-field="title_line_2">{content.title_line_2}</span>
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto" data-cms-section="content" data-cms-field="subtitle">
              {content.subtitle}
            </p>
          </div>

          <div className="prose prose-lg max-w-none space-y-8">
            <section>
              <h2 className="text-2xl font-black mb-4" data-cms-section="content" data-cms-field="intro_title">{content.intro_title}</h2>
              <p className="text-muted-foreground leading-relaxed" data-cms-section="content" data-cms-field="intro_text">
                {content.intro_text}
              </p>
            </section>

            {sections.map((section, index) => (
              <section key={`${section.title}-${index}`} className="bg-accent/5 p-6 rounded-lg border border-accent/20">
                <h2 data-cms-section="content" data-cms-field={`sections.${index}.title`} className="text-2xl font-black mb-4 text-foreground">{section.title}</h2>
                {section.intro && (
                  <p data-cms-section="content" data-cms-field={`sections.${index}.intro`} className="text-muted-foreground mb-3">{section.intro}</p>
                )}
                {/* Rich text: edited in the Pages side panel, not on the preview. */}
                <RichText html={section.content} className="text-muted-foreground" />
              </section>
            ))}

            <section>
              <h2 className="text-2xl font-black mb-4" data-cms-section="content" data-cms-field="consequences_title">{content.consequences_title}</h2>
              <p className="text-muted-foreground leading-relaxed" data-cms-section="content" data-cms-field="consequences_intro">
                {content.consequences_intro}
              </p>
              <ul className="list-disc pl-6 space-y-2 text-muted-foreground mt-4">
                {consequences.map((item, index) => (
                  <li key={`consequence-${index}`} data-cms-section="content" data-cms-field={`consequences.${index}`}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="bg-muted/30 p-6 rounded-lg border border-accent/20">
              <h2 className="text-2xl font-black mb-4 text-foreground" data-cms-section="content" data-cms-field="reporting_title">{content.reporting_title}</h2>
              <p className="text-foreground/70 mb-4" data-cms-section="content" data-cms-field="reporting_intro">
                {content.reporting_intro}
              </p>
              <div className="space-y-2 text-foreground/70">
                {reportingItems.map((item, index) => (
                  <p key={`report-${index}`}>• <span data-cms-section="content" data-cms-field={`reporting_items.${index}`}>{item}</span></p>
                ))}
              </div>
            </section>

            <section className="text-center bg-accent/10 p-8 rounded-lg border-2 border-accent/30">
              <h2 className="text-3xl font-black mb-4 text-accent-ink" data-cms-section="content" data-cms-field="closing_title">{content.closing_title}</h2>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto" data-cms-section="content" data-cms-field="closing_text">
                {content.closing_text}
              </p>
            </section>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
