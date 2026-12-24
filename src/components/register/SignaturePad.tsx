import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { AgreementCheckbox, Field, LegalDocViewer, TextInput, errorId, type LegalDoc } from "@/components/register/RegisterUI";
import { WAIVER_SUMMARY } from "@/components/register/registerCopy";
import type { SignatureDraft } from "@/lib/signatureDraft";

/**
 * The electronic signature: a pad drawn with a finger or a mouse, or
 * the full name typed instead. Shared by the sign-up's last screen, the portal's re-signing and
 * the front desk's Sign waiver. A plain electronic signature under UU ITE / PP 71/2019: the
 * database stores it with the time, IP, device, waiver version and a fingerprint of the exact text.
 */

type Point = { x: number; y: number };

const INK = "#111111";
const LINE_WIDTH = 2.4;

/**
 * The pad. It is white with dark ink (the signed copy prints it as drawn), at least 180 px tall on a
 * phone, and `touch-action: none` keeps the page from scrolling while a finger draws on it.
 */
export function SignaturePad({ id, value, onChange, defaultName = "", error }: {
  id: string;
  value: SignatureDraft | null;
  onChange: (draft: SignatureDraft | null) => void;
  /** The typed signature starts with this (the account's full name). */
  defaultName?: string;
  error?: string | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Point[][]>([]);
  const drawing = useRef(false);
  const [mode, setMode] = useState<"drawn" | "typed">(value?.kind ?? "drawn");
  const [hasInk, setHasInk] = useState(false);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = INK;
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes.current) {
      ctx.beginPath();
      stroke.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (stroke.length === 1) ctx.lineTo(stroke[0].x + 0.1, stroke[0].y + 0.1);
      ctx.stroke();
    }
  }, []);

  // Size the canvas to its box (sharp on high-density screens) and redraw on resize.
  useEffect(() => {
    if (mode !== "drawn") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      paint();
    };
    fit();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    observer?.observe(canvas);
    return () => observer?.disconnect();
  }, [mode, paint]);

  const at = (e: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const start = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    strokes.current.push([at(e)]);
    paint();
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    e.preventDefault();
    strokes.current[strokes.current.length - 1].push(at(e));
    paint();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (!canvas || strokes.current.length === 0) return;
    setHasInk(true);
    onChange({ kind: "drawn", dataUrl: canvas.toDataURL("image/png") });
  };

  const clear = () => {
    strokes.current = [];
    setHasInk(false);
    paint();
    onChange(null);
  };

  const switchTo = (next: "drawn" | "typed") => {
    strokes.current = [];
    setHasInk(false);
    setMode(next);
    onChange(next === "typed" && defaultName.trim() ? { kind: "typed", name: defaultName } : null);
  };

  const linkCls = "min-h-11 text-[15px] font-semibold text-portal-sage underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-portal-sage";

  if (mode === "typed") {
    return (
      <div className="flex flex-col gap-3">
        <Field id={id} label="Type your full name as your signature" error={error}>
          <TextInput
            id={id}
            value={value?.kind === "typed" ? value.name : ""}
            onChange={(name) => onChange(name.trim() ? { kind: "typed", name } : null)}
            error={error}
            autoComplete="name"
            maxLength={100}
          />
        </Field>
        {value?.kind === "typed" && value.name.trim() && (
          <p aria-hidden className="m-0 rounded-xl border border-portal-edge bg-white px-4 py-3 font-serif text-2xl italic text-black">
            {value.name.trim()}
          </p>
        )}
        <button type="button" className={cn(linkCls, "self-start")} onClick={() => switchTo("drawn")}>
          Draw My Signature Instead
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-[15px] font-semibold text-portal-light">Sign with your finger or mouse</span>
      <canvas
        ref={canvasRef}
        id={id}
        role="img"
        aria-labelledby={`${id}-label`}
        aria-describedby={error ? errorId(id) : undefined}
        aria-invalid={!!error || undefined}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ touchAction: "none" }}
        className={cn(
          "h-[180px] w-full cursor-crosshair select-none rounded-xl border-2 bg-white sm:h-[200px]",
          error ? "border-portal-danger" : "border-portal-edge",
        )}
      />
      {error && <p id={errorId(id)} role="alert" className="m-0 text-[14px] leading-[1.5] text-portal-red">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <button type="button" className={linkCls} onClick={clear} disabled={!hasInk && value?.kind !== "drawn"}>
          Clear
        </button>
        <button type="button" className={linkCls} onClick={() => switchTo("typed")}>
          Type My Name Instead
        </button>
      </div>
    </div>
  );
}

/**
 * The waiver block: the short summary, the full Membership Terms and Privacy Policy one tap away, one
 * tick (*I have read and agree*), and the signature. `forNames` = the children it also covers, signed
 * on their behalf by this account holder.
 */
export function WaiverSigner({ idPrefix, agreed, onAgreedChange, signature, onSignatureChange, signerName, forNames = [], errors = {} }: {
  idPrefix: string;
  agreed: boolean;
  onAgreedChange: (agreed: boolean) => void;
  signature: SignatureDraft | null;
  onSignatureChange: (draft: SignatureDraft | null) => void;
  signerName: string;
  forNames?: string[];
  errors?: { agree?: string | null; signature?: string | null };
}) {
  const [doc, setDoc] = useState<LegalDoc | null>(null);
  const behalf = forNames.length > 0 ? ` I also sign on behalf of ${joinNames(forNames)}, as their parent or guardian.` : "";
  return (
    <div className="flex flex-col gap-5">
      <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-[1.55] text-portal-soft">
        {WAIVER_SUMMARY.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <div className="flex flex-wrap gap-x-5">
        <button type="button" className="min-h-11 text-[15px] font-semibold text-portal-sage underline-offset-4 hover:underline" onClick={() => setDoc("terms")}>
          Read the Membership Terms
        </button>
        <button type="button" className="min-h-11 text-[15px] font-semibold text-portal-sage underline-offset-4 hover:underline" onClick={() => setDoc("privacy")}>
          Read the Privacy Policy
        </button>
      </div>
      <AgreementCheckbox id={`${idPrefix}-agree`} checked={agreed} onChange={onAgreedChange} error={errors.agree}>
        I have read and agree to the Membership Terms, including the training waiver, and the Privacy Policy.{behalf}
      </AgreementCheckbox>
      <SignaturePad id={`${idPrefix}-signature`} value={signature} onChange={onSignatureChange} defaultName={signerName} error={errors.signature} />
      <LegalDocViewer doc={doc} onClose={() => setDoc(null)} />
    </div>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
