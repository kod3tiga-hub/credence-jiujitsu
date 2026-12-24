import { createContext, useContext, type ReactNode } from "react";

/**
 * Marks the subtree as "rendering inside a CMS editor preview".
 *
 * Inline editing makes a text node `contenteditable`, which only behaves if the anchored element
 * holds ONE text node. Some animation primitives split their text (`MaskedWords` renders a span
 * per word), which would make the caret jump and corrupt the words. Instead of a `previewMode`
 * prop on every section, the primitives read this context and render plain text in a preview.
 *
 * The public site never provides this context, so `isCmsPreview` is false there.
 */
const CmsPreviewContext = createContext(false);

export function CmsPreviewProvider({ children }: { children: ReactNode }) {
  return <CmsPreviewContext.Provider value={true}>{children}</CmsPreviewContext.Provider>;
}

/** True only inside a CMS editor preview frame. */
export function useIsCmsPreview(): boolean {
  return useContext(CmsPreviewContext);
}
