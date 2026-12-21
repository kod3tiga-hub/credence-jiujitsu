/** Google's four-colour "G", for anything marked as coming from Google. */
export default function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z" />
      <path fill="#34A853" d="M3.5 7.4l3.2 2.3C7.5 8 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.9 3.3 14.7 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z" />
      <path fill="#4A90E2" d="M12 21.6c2.6 0 4.8-.9 6.4-2.5l-3-2.4c-.8.6-1.9 1.1-3.4 1.1-3.7 0-5.2-2.5-5.4-3.8l-3.1 2.4c1.6 3 4.8 5.2 8.5 5.2z" />
      <path fill="#FBBC05" d="M3.5 16.4l3.1-2.4c-.1-.3-.2-.7-.2-1s.1-.7.2-1L3.5 9.6C2.8 10.9 2.4 11.9 2.4 12s.4 1.1 1.1 2.4z" />
    </svg>
  );
}
