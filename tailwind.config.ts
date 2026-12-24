import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['Eurostile', 'Barlow', 'Inter', 'sans-serif'],
        display: ['Eurostile', '"Saira Condensed"', 'Barlow', 'sans-serif'],
        barlow: ['Eurostile', 'Barlow', 'sans-serif'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        sage: {
          DEFAULT: "hsl(var(--sage))",
          dark: "hsl(var(--sage-dark))",
        },
        charcoal: "hsl(var(--charcoal))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        // Status tones - use through StatusChip / STATUS_TONE_CLASS (src/lib/statusTone.ts).
        status: {
          success: "hsl(var(--status-success))",
          warning: "hsl(var(--status-warning))",
          info: "hsl(var(--status-info))",
          error: "hsl(var(--status-error))",
          neutral: "hsl(var(--status-neutral))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
          // Sage text on a white or grey surface, where the accent itself fails contrast.
          ink: "hsl(var(--accent-ink))",
        },
        // Coach portal identity.
        coach: {
          DEFAULT: "hsl(var(--coach))",
          foreground: "hsl(var(--coach-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        "gym-bg": "#0d0e12",
        "gym-surface": "#141418",
        "gym-card": "#1a1a1f",
        "gym-border": "rgba(255,255,255,0.07)",
        "gym-border-hover": "rgba(255,255,255,0.13)",
        "gym-green": "#00e676",
        "gym-green-dim": "rgba(0,230,118,0.10)",
        "gym-amber": "#fbbf24",
        "gym-amber-dim": "rgba(251,191,36,0.10)",
        "gym-blue": "#60a5fa",
        "gym-blue-dim": "rgba(96,165,250,0.10)",
        "gym-red": "#f87171",
        "gym-red-dim": "rgba(248,113,113,0.10)",
        "gym-muted": "#6b6b78",
        "gym-sub": "#9a9aa8",
        // Member + coach portal.
        // The exact greys of the design, named by role so pages never re-type a hex.
        portal: {
          bg: "#0a0a0a",
          card: "#121212",
          hover: "#161616",
          raised: "#1a1a1a",
          row: "#1c1c1c",
          chip: "#1f1f1f",
          line: "#262626",
          edge: "#333333",
          "edge-hi": "#3d3d3d",
          faint: "#4d4d4d",
          ghost: "#5c5c5c",
          off: "#6b6b6b",
          dim: "#8a8a8a",
          sub: "#a6a6a6",
          soft: "#d9d9d9",
          light: "#e5e5e5",
          sage: "#8db097",
          "sage-hi": "#a3c2ab",
          "sage-lt": "#b9d3c0",
          "sage-deep": "#5b7a64",
          green: "#4ade80",
          amber: "#fbbf24",
          red: "#f87171",
          danger: "#ef4444",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      // Named transition timings. Never write `duration-[340ms]` / `delay-[50ms]` /
      // `ease-[cubic-bezier(…)]`: tailwindcss-animate registers its own duration/delay/ease
      // utilities, so an arbitrary value matches two plugins, Tailwind calls it ambiguous and emits
      // NO CSS (those transitions silently ran at the 150 ms default). A named value compiles to
      // both transition-* and animation-*.
      transitionDuration: {
        // Portal motion tokens (src/lib/portalMotion.ts): press 120 · fast 150 · base 220 · slow 400.
        120: "120ms",
        220: "220ms",
        340: "340ms",
        350: "350ms",
        360: "360ms",
        380: "380ms",
        400: "400ms",
        450: "450ms",
      },
      transitionDelay: {
        40: "40ms",
        50: "50ms",
        60: "60ms",
      },
      transitionTimingFunction: {
        // iOS sheet curve - menus, drawers, accordions.
        sheet: "cubic-bezier(0.32, 0.72, 0, 1)",
        // Springy overshoot - the statement CTA shimmer.
        overshoot: "cubic-bezier(0.175, 0.885, 0.32, 1.275)",
        // Gentle symmetric sway - the announcement link on hover.
        sway: "cubic-bezier(0.37, 0, 0.63, 1)",
        // Portal motion tokens (src/lib/portalMotion.ts).
        "portal-out": "cubic-bezier(.2, 0, 0, 1)",
        "portal-in": "cubic-bezier(.4, 0, 1, 1)",
        "portal-inout": "cubic-bezier(.4, 0, .2, 1)",
        "portal-settle": "cubic-bezier(.34, 1.3, .64, 1)",
      },
      keyframes: {
        // Portal motion: ccUp / ccIn / ccSpin / ccShimmer.
        "portal-up": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        "portal-in": { from: { opacity: "0", transform: "translateX(24px)" }, to: { opacity: "1", transform: "none" } },
        "portal-shimmer": { "0%": { transform: "translateX(-120%)" }, "60%, 100%": { transform: "translateX(220%)" } },
        "portal-pulse": { "0%, 100%": { opacity: ".45" }, "50%": { opacity: "1" } },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in-left": {
          "0%": { opacity: "0", transform: "translateX(-30px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "fade-in-right": {
          "0%": { opacity: "0", transform: "translateX(30px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "hero-hit": {
          "0%": {
            opacity: "0",
            transform: "scale(1.12)",
            filter: "blur(6px)",
          },
          "100%": {
            opacity: "1",
            transform: "scale(1)",
            filter: "blur(0px)",
          },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(40px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "hero-cta-pop": {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "hero-flash-zoom": {
          "0%": { transform: "scale(1.2)" },
          "100%": { transform: "scale(1)" },
        },
        "hero-spotlight": {
          "0%": { opacity: "0.9" },
          "100%": { opacity: "0.4" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "float": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
        "pulse-slow": {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "0.8" },
        },
        "scroll-indicator": {
          "0%, 100%": { transform: "translateY(0)", opacity: "1" },
          "50%": { transform: "translateY(8px)", opacity: "0.5" },
        },
        "sb-pulse": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.35" },
        },
        "marquee-horizontal": {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.6s ease-out forwards",
        "fade-in-left": "fade-in-left 0.6s ease-out forwards",
        "fade-in-right": "fade-in-right 0.6s ease-out forwards",
        "hero-hit": "hero-hit 0.28s cubic-bezier(0.34, 1.56, 0.64, 1) forwards",
        "hero-cta-pop": "hero-cta-pop 0.28s ease-out forwards",
        "hero-flash-zoom": "hero-flash-zoom 1s ease-out forwards",
        "hero-spotlight": "hero-spotlight 1s ease-out forwards",
        "slide-up": "slide-up 0.8s ease-out forwards",
        "scale-in": "scale-in 0.5s ease-out forwards",
        "float": "float 3s ease-in-out infinite",
        "pulse-slow": "pulse-slow 2s ease-in-out infinite",
        "scroll-indicator": "scroll-indicator 1.5s ease-in-out infinite",
        "sb-pulse": "sb-pulse 1.6s ease-in-out infinite",
        "marquee-horizontal": "marquee-horizontal 80s linear infinite",
        "portal-up": "portal-up 0.2s ease-out",
        "portal-up-slow": "portal-up 0.25s ease-out",
        "portal-in": "portal-in 0.3s cubic-bezier(.2,0,0,1)",
        "portal-shimmer": "portal-shimmer 3.2s ease-in-out infinite",
        "portal-pulse": "portal-pulse 1.4s ease-in-out infinite",
      },
    },
  },
  safelist: [
    "bg-blue-500/10",   "border-blue-500/40",   "bg-blue-500",
    "bg-purple-500/10", "border-purple-500/40", "bg-purple-500",
    "bg-rose-500/10",   "border-rose-500/40",   "bg-rose-500",
    "bg-red-500/10",    "border-red-500/40",    "bg-red-500",
    "bg-teal-500/10",   "border-teal-500/40",   "bg-teal-500",
  ],
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
