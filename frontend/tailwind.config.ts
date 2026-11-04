import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

/** Référence un jeton de couleur (triplet RVB) en conservant la gestion de l'opacité de Tailwind. */
const token = (name: string) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** Entrée d'échelle typographique alimentée par les jetons (taille/interligne responsives). */
const type = (name: string, weight: string, tracking = "0") =>
  [`var(--text-${name}-size)`, { lineHeight: `var(--text-${name}-line)`, fontWeight: weight, letterSpacing: tracking }] as [
    string,
    { lineHeight: string; fontWeight: string; letterSpacing: string },
  ];

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    // Points de rupture : mobile < 640, tablette ≥ 640 (sm), bureau ≥ 1024 (lg).
    screens: { sm: "640px", md: "768px", lg: "1024px", xl: "1280px", "2xl": "1536px" },
    colors: {
      transparent: "transparent",
      current: "currentColor",
      background: token("background"),
      surface: token("surface"),
      "surface-raised": token("surface-raised"),
      "surface-sunken": token("surface-sunken"),
      border: token("border"),
      "border-strong": token("border-strong"),
      text: token("text"),
      "text-muted": token("text-muted"),
      "text-subtle": token("text-subtle"),
      "text-inverse": token("text-inverse"),
      primary: token("primary"),
      "primary-hover": token("primary-hover"),
      "on-primary": token("on-primary"),
      "primary-text": token("primary-text"),
      "primary-soft": token("primary-soft"),
      accent: token("accent"),
      success: token("success"),
      warning: token("warning"),
      danger: token("danger"),
      info: token("info"),
      "focus-ring": token("focus-ring"),
      scrim: token("scrim"),
      "chart-1": token("chart-1"),
      "chart-2": token("chart-2"),
      "chart-3": token("chart-3"),
      "chart-4": token("chart-4"),
      "chart-5": token("chart-5"),
    },
    fontFamily: {
      sans: ["var(--font-sans)"],
      mono: ["var(--font-mono)"],
    },
    fontSize: {
      display: type("display", "700", "-0.02em"),
      h1: type("h1", "600", "-0.01em"),
      h2: type("h2", "600", "-0.005em"),
      h3: type("h3", "600"),
      "body-lg": type("body-lg", "400", "var(--tracking-text)"),
      body: type("body", "400", "var(--tracking-text)"),
      caption: type("caption", "400", "var(--tracking-text)"),
      // Identifiants du parc : à utiliser avec font-mono.
      identifier: type("identifier", "500", "0.01em"),
      "identifier-lg": type("identifier-lg", "500", "0"),
      "label-mono": type("label-mono", "500", "0.02em"),
    },
    borderRadius: {
      none: "0",
      sm: "var(--radius-sm)",
      md: "var(--radius-md)",
      lg: "var(--radius-lg)",
      full: "9999px",
    },
    boxShadow: {
      none: "none",
      sm: "var(--shadow-sm)",
      md: "var(--shadow-md)",
      lg: "var(--shadow-lg)",
    },
    transitionDuration: {
      DEFAULT: "var(--duration-base)",
      fast: "var(--duration-fast)",
      base: "var(--duration-base)",
      slow: "var(--duration-slow)",
    },
    transitionTimingFunction: {
      DEFAULT: "var(--ease-standard)",
      standard: "var(--ease-standard)",
      emphasized: "var(--ease-emphasized)",
      exit: "var(--ease-exit)",
    },
    extend: {
      // Pas de 4 px : l'échelle par défaut de Tailwind (1 = 4 px) est conservée ; on ajoute les valeurs de mise en page.
      spacing: {
        page: "var(--page-margin)",
        gutter: "var(--page-gutter)",
        touch: "var(--touch-target)",
      },
      minHeight: { touch: "var(--touch-target)" },
      minWidth: { touch: "var(--touch-target)" },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.97)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "slide-in-right": {
          from: { opacity: "0", transform: "translateX(16px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        shimmer: {
          "0%": { opacity: "1" },
          "50%": { opacity: "0.5" },
          "100%": { opacity: "1" },
        },
        spin: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        "fade-in": "fade-in var(--duration-base) var(--ease-standard) both",
        "slide-up": "slide-up var(--duration-slow) var(--ease-standard) both",
        "scale-in": "scale-in var(--duration-base) var(--ease-emphasized) both",
        "slide-in-right": "slide-in-right var(--duration-slow) var(--ease-standard) both",
        shimmer: "shimmer 1.6s ease-in-out infinite",
        spin: "spin 0.8s linear infinite",
      },
    },
  },
  // `hover:` ne s'applique qu'aux appareils qui savent survoler : sur tactile, plus de survol « collé » après un appui.
  future: { hoverOnlyWhenSupported: true },
  plugins: [
    // Adaptation selon le mode de saisie réel (et non la seule largeur d'écran) : une tablette est tactile,
    // un portable avec souris est précis.
    plugin(({ addVariant }) => {
      addVariant("coarse", "@media (pointer: coarse)");
      addVariant("fine", "@media (pointer: fine)");
    }),
  ],
} satisfies Config;
