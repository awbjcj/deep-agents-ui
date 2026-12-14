import plugin from "tailwindcss/plugin";
import typography from "@tailwindcss/typography";
import forms from "@tailwindcss/forms";
import tailwindcssAnimate from "tailwindcss-animate";
import headlessui from "@headlessui/tailwindcss";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // ThemeProvider and the first-paint script both toggle the root .dark class.
  darkMode: "class",
  theme: {
    extend: {
      spacing: {
        touch: "var(--aptiv-target)",
      },
      fontSize: {
        xxs: [
          "var(--font-size-xxs)",
          {
            lineHeight: "1.125rem", // 18px
          },
        ],
        xs: [
          "var(--font-size-xs)",
          {
            lineHeight: "1.125rem", // 18px
          },
        ],
        sm: [
          "var(--font-size-sm)",
          {
            lineHeight: "1.25rem", // 20px
          },
        ],
        base: [
          "var(--font-size-base)",
          {
            lineHeight: "1.5rem", // 24px
          },
        ],
        lg: [
          "var(--font-size-lg)",
          {
            lineHeight: "1.75rem", // 28px
            letterSpacing: "-0.01em", // tracking-tight
          },
        ],
        xl: [
          "var(--font-size-xl)",
          {
            lineHeight: "1.875rem", // 30px
            letterSpacing: "-0.01em", // tracking-tight
          },
        ],
      },
      fontFamily: {
        mono: ["var(--font-family-mono)"],
      },
      letterSpacing: {
        tighter: "-0.04em",
        tight: "-0.03em",
        snug: "-0.02em",
        normal: "0",
        wide: "0.03em",
      },
      lineHeight: {
        tight: "1.20",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "var(--aptiv-radius)",
        sm: "var(--radius-sm)",
        xs: "3px",
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
      },
      backgroundColor: {
        // NOTE: `primary` intentionally falls through to `colors.primary`
        // (var(--primary) → Aptiv teal) so that `bg-primary` and its
        // opacity modifiers (`bg-primary/10`, `bg-primary/90`) render the
        // brand teal. Overriding it here previously mapped `bg-primary` to the
        // app background and silently dropped all opacity variants.
        secondary: "var(--bg-secondary)",
        tertiary: "var(--bg-tertiary)",
        quaternary: "var(--bg-quaternary)",

        "brand-tertiary": "var(--bg-brand-tertiary)",

        "success-primary": "var(--bg-success-primary)",
        "success-secondary": "var(--bg-success-secondary)",
        "error-primary": "var(--bg-error-primary)",
        "error-secondary": "var(--bg-error-secondary)",
        "warning-primary": "var(--bg-warning-primary)",
        "warning-secondary": "var(--bg-warning-secondary)",
      },
      borderColor: {
        primary: "var(--border-primary)",
        error: "var(--border-error)",
        "error-strong": "var(--border-error-strong)",
        brand: "var(--border-brand)",
        "brand-subtle": "var(--border-brand-subtle)",
        strong: "var(--border-strong)",
        warning: "var(--border-warning)",
        success: "var(--border-success)",
        "status-orange": "var(--border-status-orange)",
      },
      textColor: {
        primary: "var(--text-primary)",
        // shadcn pairings: white-on-teal / foreground-on-muted. These keys are
        // required by `text-primary-foreground` / `text-secondary-foreground`
        // (used on filled buttons, avatars and badges) and were previously
        // absent because the `primary` override replaced the nested object.
        "primary-foreground": "var(--primary-foreground)",
        "secondary-foreground": "var(--secondary-foreground)",
        error: "var(--text-error)",
        warning: "var(--text-warning)",
        success: "var(--text-success)",
        "brand-primary": "var(--text-brand-primary)",
        "brand-secondary": "var(--text-brand-secondary)",
        "status-orange": "var(--text-status-orange)",
        "button-primary": "var(--text-button-primary)",
      },
      colors: {
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        sidebar: {
          DEFAULT: "var(--sidebar)",
        },
      },
      typography: {
        playground: {
          css: {
            "--tw-prose-bullets": "var(--aptiv-action)",
            "--tw-prose-counters": "var(--aptiv-action)",
            "--tw-prose-invert-bullets": "var(--aptiv-action)",
            "--tw-prose-invert-counters": "var(--aptiv-action)",
            "h1, h2, h3, h4, h5, h6": {
              fontWeight: "bold",
            },
            h1: {
              fontSize: "24px",
            },
            h2: {
              fontSize: "20px",
            },
            h3: {
              fontSize: "18px",
            },
            h4: {
              fontSize: "16px",
            },
            h5: {
              fontSize: "14px",
            },
            h6: {
              fontSize: "12px",
            },
            ul: {
              marginLeft: "20px !important",
              listStyleType: "disc !important",
            },
            ol: {
              marginLeft: "20px !important",
              listStyleType: "decimal !important",
            },
            a: {
              color: "var(--aptiv-link-fg)",
              textDecoration: "underline",
              "&:hover": {
                textDecoration: "underline",
              },
            },
            table: {
              width: "100%",
              borderCollapse: "collapse",
              th: {
                padding: "0.5rem",
                border: "1px solid var(--border)",
                backgroundColor: "var(--muted)",
                fontWeight: "bold",
                textAlign: "left",
              },
              td: {
                padding: "0.5rem",
                border: "1px solid var(--border)",
              },
            },
            blockquote: {
              borderLeft: "3px solid var(--aptiv-action)",
              paddingLeft: "1rem",
              marginLeft: "0",
              fontStyle: "italic",
            },

            "s, strike, del": {
              textDecoration: "line-through",
            },
          },
        },
      },
    },
  },
  plugins: [
    typography,
    forms,
    tailwindcssAnimate,
    headlessui,
    plugin(({ addUtilities, addBase }) => {
      addBase({
        input: {
          borderWidth: "0",
          padding: "0",
        },
        // Global scrollbar styles for all scrollable elements
        "html, body, *": {
          "scrollbar-width": "thin",
          "scrollbar-color": "var(--scrollbar-thumb) var(--bg-primary)",
        },
        "html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar":
          {
            width: "8px",
            background: "var(--bg-primary)",
          },
        "html::-webkit-scrollbar-track, body::-webkit-scrollbar-track, *::-webkit-scrollbar-track":
          {
            background: "var(--bg-primary)",
          },
        "html::-webkit-scrollbar-thumb, body::-webkit-scrollbar-thumb, *::-webkit-scrollbar-thumb":
          {
            background: "var(--scrollbar-thumb)",
            "border-radius": "4px",
          },
        "html::-webkit-scrollbar-thumb:hover, body::-webkit-scrollbar-thumb:hover, *::-webkit-scrollbar-thumb:hover":
          {
            background: "var(--scrollbar-thumb-hover)",
          },
      });

      // https://github.com/tailwindlabs/tailwindcss/discussions/12127
      addUtilities({
        ".break-anywhere": {
          "@supports (overflow-wrap: anywhere)": {
            "overflow-wrap": "anywhere",
          },
          "@supports not (overflow-wrap: anywhere)": {
            "word-break": "break-word",
          },
        },
      });
    }),
  ],
};
