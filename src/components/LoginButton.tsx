import { useState } from "react";

type LoginButtonProps = {
  onLogin?: () => Promise<void> | void;
  onAfterSuccess?: () => void;
  className?: string;
};

function LoginArrowIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M7.5 12h7m0 0-2.2-2.2M14.5 12l-2.2 2.2M16.5 8.5V15.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 6 9 17l-5-5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function LoginButton({ onLogin, onAfterSuccess, className }: LoginButtonProps) {
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");

  const handleClick = async () => {
    if (status !== "idle") return;

    // For pure navigation usage (no auth request), skip transient loading/success states.
    if (!onLogin && onAfterSuccess) {
      onAfterSuccess();
      return;
    }

    setStatus("loading");

    try {
      if (onLogin) {
        await onLogin();
      } else {
        await new Promise((resolve) => setTimeout(resolve, 700));
      }

      setStatus("success");
      await new Promise((resolve) => setTimeout(resolve, 500));
      onAfterSuccess?.();
      setStatus("idle");
    } catch {
      setStatus("idle");
    }
  };

  const isBusy = status === "loading";
  const isSuccess = status === "success";

  return (
    <>
      <button
        type="button"
        className={`cjj-login-btn ${isBusy || isSuccess ? "cjj-login-btn--active" : ""} ${className || ""}`.trim()}
        disabled={status !== "idle"}
        onClick={handleClick}
      >
        {isBusy ? (
          <>
            <span className="cjj-login-btn__icon" aria-hidden="true">
              <span className="cjj-login-btn__spinner" />
            </span>
            <span className="cjj-login-btn__text">Signing in...</span>
          </>
        ) : isSuccess ? (
          <>
            <span className="cjj-login-btn__icon" aria-hidden="true">
              <CheckIcon />
            </span>
            <span className="cjj-login-btn__text">Signed in</span>
          </>
        ) : (
          <>
            <span className="cjj-login-btn__icon" aria-hidden="true">
              <LoginArrowIcon />
            </span>
            <span className="cjj-login-btn__text">Login</span>
          </>
        )}
      </button>
    </>
  );
}
