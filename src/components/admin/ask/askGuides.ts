import { canAccessAdminPath } from "@/lib/adminAccess";
import type { PageHelp } from "@/components/admin/help/adminHelpTypes";
import { readQuestion } from "@/components/admin/ask/askSynonyms";

/**
 * Ask's Guides ("Guide"): every page's written
 * help topics, flattened into one list the viewer may open. Pure. Nothing is generated: a reply is
 * a Guide that already exists.
 */
export interface AskGuide {
  /** The page's route, opened when the Guide is picked. */
  pagePath: string;
  pageTitle: string;
  topicId: string;
  question: string;
  /** The Guide has a walkthrough, so **Show me how** can start it. */
  hasWalkthrough: boolean;
  /** The `data-help` part its walkthrough starts on: opening the Guide flashes it. */
  part?: string;
  /** Lower-case page name and question, for ranking: a Merch Orders Guide is about merch orders. */
  questionText: string;
  /** Lower-case question, answer, steps and page name, for matching. */
  text: string;
}

const plain = (s: string) => s.replace(/\*/g, "").toLowerCase();

/**
 * Every Guide of every page the viewer may open (`canAccessAdminPath`, a moderator never
 * gets a Guide that leads to a page they are refused). A detail page (`/admin/members/:id`) has
 * no address to open without a chosen record, so its Guides are left out.
 */
export function askGuideIndex(
  pages: PageHelp[],
  viewer: { isModerator: boolean; permissions?: string[] | null },
): AskGuide[] {
  return pages
    .filter((page) => !page.path.includes(":") && canAccessAdminPath(page.path, viewer))
    .flatMap((page) =>
      page.topics.map((topic) => ({
        pagePath: page.path,
        pageTitle: page.title,
        topicId: topic.id,
        question: topic.question,
        hasWalkthrough: Boolean(topic.guide?.length),
        part: topic.guide?.[0]?.target,
        questionText: plain(`${page.title} ${topic.question}`),
        text: plain([page.title, topic.question, ...topic.answer, ...(topic.steps ?? [])].join(" ")),
      })),
    );
}

/**
 * **Try asking**: example questions shown in an empty box, Indonesian first, so the admin
 * sees that Indonesian works. Each must find a Guide.
 */
export const ASK_EXAMPLES = [
  "absen member",
  "verifikasi bukti bayar",
  "perpanjang paket",
  "hapus jadwal",
  "tambah pelatih",
  "unduh laporan",
  "add a coach",
];

/** The examples that find at least one Guide this viewer may open, five at most. */
export function askExamples(index: AskGuide[]): string[] {
  return ASK_EXAMPLES.filter((q) => matchGuides(index, q).length > 0).slice(0, 5);
}

/** The words of a question, lower-case, without punctuation. */
const wordsOf = (typed: string) => typed.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean);

const guideHas = (text: string, group: string[]) => group.some((w) => text.includes(w));

/** How well a Guide's question answers the words: the whole phrase, every word, or neither (the answer does). */
const PHRASE_IN_QUESTION = 0;
const WORDS_IN_QUESTION = 1;
const WORDS_IN_ANSWER = 2;

/**
 * Guides answering every word typed, best first. Indonesian words are read through the synonym
 * list and filler words skipped (`readQuestion`). Guides whose question answers the words
 * come before those that only mention them in the answer; within each, the open page's Guides
 * come first, then the whole phrase in the question before every word in it. So on
 * Schedule "hapus" leads with "Delete a class from the schedule", while "absen" still leads with
 * Bookings' "Mark a member as absent" over a Schedule Guide that only mentions it.
 */
export function matchGuides(index: AskGuide[], typed: string, { pagePath }: { pagePath?: string } = {}): AskGuide[] {
  const { groups, phrase } = readQuestion(wordsOf(typed));
  if (groups.length === 0) return [];
  return index
    .map((guide) => {
      if (!groups.every((g) => guideHas(guide.text, g))) return null;
      const fit = guide.questionText.includes(phrase)
        ? PHRASE_IN_QUESTION
        : groups.every((g) => guideHas(guide.questionText, g))
          ? WORDS_IN_QUESTION
          : WORDS_IN_ANSWER;
      return { guide, rank: [fit === WORDS_IN_ANSWER ? 1 : 0, guide.pagePath === pagePath ? 0 : 1, fit] };
    })
    .filter((x): x is { guide: AskGuide; rank: number[] } => x !== null)
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])
    .map((x) => x.guide);
}

/** The nearest replies offered when a question matched nothing. */
export const NEAREST_LIMIT = 3;

/**
 * For a question no Guide answers in full (`matchGuides` is empty): the Guides answering the
 * most of its words, at most three. More words answered first, then more of them in the
 * question rather than the answer, then the open page's Guides. A Guide that answers none
 * of the words is never offered, so a question with no known word gets no nearest reply.
 */
export function nearestGuides(index: AskGuide[], typed: string, { pagePath }: { pagePath?: string } = {}): AskGuide[] {
  const { groups } = readQuestion(wordsOf(typed));
  if (groups.length === 0) return [];
  return index
    .map((guide) => {
      const inText = groups.filter((g) => guideHas(guide.text, g)).length;
      const inQuestion = groups.filter((g) => guideHas(guide.questionText, g)).length;
      return { guide, rank: [-inText, -inQuestion, guide.pagePath === pagePath ? 0 : 1] };
    })
    .filter((x) => x.rank[0] < 0)
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])
    .slice(0, NEAREST_LIMIT)
    .map((x) => x.guide);
}
