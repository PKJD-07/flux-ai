/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: "var(--flux-bg)",
        surface: {
          DEFAULT: "var(--flux-surface)",
          el: "var(--flux-surface-el)",
          hi: "var(--flux-surface-hi)",
        },
        line: {
          DEFAULT: "var(--flux-border)",
          em: "var(--flux-border-em)",
          strong: "var(--flux-border-strong)",
        },
        ink: {
          DEFAULT: "var(--flux-text)",
          2: "var(--flux-text-secondary)",
        },
        muted: "var(--flux-text-muted)",
        accent: { DEFAULT: "var(--flux-accent)", soft: "var(--flux-accent-soft)" },
        "on-accent": "var(--flux-on-accent)",
        income: { DEFAULT: "var(--flux-income)", soft: "var(--flux-income-soft)" },
        expense: { DEFAULT: "var(--flux-expense)", soft: "var(--flux-expense-soft)" },
        savings: { DEFAULT: "var(--flux-savings)", soft: "var(--flux-savings-soft)" },
        warning: { DEFAULT: "var(--flux-warning)", soft: "var(--flux-warning-soft)" },
        critical: {
          DEFAULT: "var(--flux-critical)",
          soft: "var(--flux-critical-soft)",
          fill: "var(--flux-critical-fill)",
        },
        ai: { DEFAULT: "var(--flux-ai)", soft: "var(--flux-ai-soft)" },
      },
      // Inter is second in each list so it covers any glyph (such as ₹) the first font lacks
      fontFamily: {
        sans: ['"Inter Variable"', "system-ui", "sans-serif"],
        display: ['"Space Grotesk Variable"', '"Inter Variable"', "sans-serif"],
        mono: ['"JetBrains Mono Variable"', '"Inter Variable"', "monospace"],
      },
    },
  },
  plugins: [],
};
