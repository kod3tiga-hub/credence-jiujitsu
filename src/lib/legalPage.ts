// Shared tokens for the legal pages (Terms, Privacy, Cookie Policy) - see LegalPage.tsx.

export const LEGAL_HEADING_CLS =
  "font-display text-xl md:text-2xl font-black uppercase leading-tight tracking-wide text-white";
export const LEGAL_BODY_CLS =
  "text-[15px] leading-relaxed text-foreground/70";

/** Anchor id for clause `index` - the contents rail links to it. */
export const legalClauseId = (index: number) => `clause-${index + 1}`;
