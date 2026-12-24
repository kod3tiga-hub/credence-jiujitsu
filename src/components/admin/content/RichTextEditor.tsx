/**
 * The shared rich-text editor: bold, italic, underline,
 * H2 / H3, bullet and numbered lists, link, quote, and a photo inside the text. No colours
 * and no font sizes - pasted styling is dropped because the editor has nothing to hold it.
 *
 * Built on TipTap (bundled with the app - no external origin, so the CSP is unchanged). Load
 * it lazily (`RichTextEditorLazy` in PagesManager) so the editor ships only to admins who open it.
 *
 * Writes HTML, sanitised with `sanitizeRichText`; an empty editor writes "". Render the
 * result with `RichText`. Photos go through the shared cropper and the `page-images` bucket.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import {
  Bold,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Underline,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ImageUploadField } from "@/components/shared/ImageUploadField";
import { FAILURE_NEXT_SAME_FILE, showFailureToast } from "@/components/shared/failureToast";
import { uploadPageImage } from "@/components/admin/content/PageImageUpload";
import { FORM_INPUT_CLS } from "@/lib/formStyles";
import { refuseWhileOffline } from "@/lib/offline";
import { isRichTextEmpty } from "@/lib/richText";
import { sanitizeRichText } from "@/lib/sanitize";
import type { PhotoKind } from "@/lib/imageSpecs";
import { cn } from "@/lib/utils";

export interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  /** Read out for the text area (e.g. "Privacy Policy - section 3 text"). */
  label: string;
  /** Folder inside the `page-images` bucket for photos added to the text. */
  imageFolder?: string;
  /** How the cropper frames a photo added to the text. */
  photoSpec?: PhotoKind;
}

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      HTMLAttributes: { target: null, rel: null },
    },
  }),
  Image.configure({ inline: false, allowBase64: false }),
];

/** What the admin typed into the link box, as an href: an email, a page path, or a web address. */
function normaliseLinkInput(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (/^(https?:|mailto:|tel:)/i.test(value) || value.startsWith("/")) return value;
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(value)) return `mailto:${value}`;
  return `https://${value}`;
}

const output = (editor: Editor) => {
  // The empty paragraph TipTap keeps after a list or photo (so the caret can leave it) is not stored.
  const html = sanitizeRichText(editor.getHTML()).replace(/(?:<p><\/p>)+$/, "");
  return isRichTextEmpty(html) ? "" : html;
};

export default function RichTextEditor({ value, onChange, label, imageFolder = "page-content", photoSpec = "pageImage" }: RichTextEditorProps) {
  /** The last HTML this editor handed out, so the echo of its own change is not loaded back in. */
  const emitted = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: value || "",
    editorProps: {
      attributes: {
        class: "rich-text min-h-[12rem] max-h-[32rem] overflow-y-auto px-3 py-2.5 text-sm leading-relaxed text-foreground/80 outline-none",
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ editor: e }) => {
      const html = output(e);
      emitted.current = html;
      onChangeRef.current(html);
    },
  });

  // A new value from outside (another row, a reset after Discard) replaces the text.
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(value || "", { emitUpdate: false });
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            underline: e.isActive("underline"),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            bullets: e.isActive("bulletList"),
            numbers: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            link: e.isActive("link"),
          }
        : null,
  });

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card transition-colors focus-within:border-accent">
      <div role="toolbar" aria-label="Text formatting" className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/30 px-1.5 py-1">
        <ToolButton label="Bold" active={state?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Italic" active={state?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Underline" active={state?.underline} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <Underline className="h-4 w-4" />
        </ToolButton>
        <Divider />
        <ToolButton label="Heading" active={state?.h2} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
          <Heading2 className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Subheading" active={state?.h3} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>
          <Heading3 className="h-4 w-4" />
        </ToolButton>
        <Divider />
        <ToolButton label="Bullet list" active={state?.bullets} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Numbered list" active={state?.numbers} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Quote" active={state?.quote} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
          <Quote className="h-4 w-4" />
        </ToolButton>
        <Divider />
        <LinkButton editor={editor} active={!!state?.link} />
        <PhotoButton editor={editor} folder={imageFolder} spec={photoSpec} />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function ToolButton({ label, active, onClick, children, disabled }: { label: string; active?: boolean; onClick?: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      // Keep the text selection while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        active && "bg-accent text-background hover:bg-accent hover:text-background",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px bg-border" />;

function LinkButton({ editor, active }: { editor: Editor | null; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState("");

  const onOpenChange = (next: boolean) => {
    if (next) setHref(String(editor?.getAttributes("link").href ?? ""));
    setOpen(next);
  };

  const apply = () => {
    if (!editor) return;
    const url = normaliseLinkInput(href);
    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else if (editor.state.selection.empty && !editor.isActive("link")) {
      // Nothing selected: the address itself becomes the linked text.
      editor.chain().focus().insertContent({ type: "text", text: href.trim(), marks: [{ type: "link", attrs: { href: url } }] }).run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    }
    setOpen(false);
  };

  const remove = () => {
    editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Link"
          title="Link"
          aria-pressed={active}
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
            active && "bg-accent text-background hover:bg-accent hover:text-background",
          )}
        >
          <Link2 className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3 rounded-xl">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <Input
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder="/privacy, https://… or an email"
            aria-label="Link address"
            className={FORM_INPUT_CLS}
          />
          <p className="text-[11px] text-muted-foreground">A page of this site opens in place; any other address opens in a new tab.</p>
          <div className="flex justify-end gap-2">
            {active && (
              <button type="button" onClick={remove} className="h-9 rounded-xl px-3 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10">
                Remove link
              </button>
            )}
            <button type="submit" className="h-9 rounded-xl bg-accent px-4 text-sm font-semibold text-background transition-colors hover:bg-accent/90">
              Apply
            </button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function PhotoButton({ editor, folder, spec }: { editor: Editor | null; folder: string; spec: PhotoKind }) {
  const [uploading, setUploading] = useState(false);

  /** Throws after its toast, so the cropper stays open on the photo (ImageUploadField's contract). */
  const upload = async (file: File) => {
    setUploading(true);
    try {
      refuseWhileOffline("photo");
      const src = await uploadPageImage(file, folder);
      editor?.chain().focus().setImage({ src, alt: "" }).run();
    } catch (error) {
      showFailureToast({ title: "Couldn't upload the photo", error, next: FAILURE_NEXT_SAME_FILE });
      throw error;
    } finally {
      setUploading(false);
    }
  };

  return (
    <ImageUploadField spec={spec} onChange={upload} disabled={!editor}>
      {({ open, busy }) => (
        <ToolButton label="Add a photo" onClick={open} disabled={busy || !editor}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : <ImagePlus className="h-4 w-4" />}
        </ToolButton>
      )}
    </ImageUploadField>
  );
}
