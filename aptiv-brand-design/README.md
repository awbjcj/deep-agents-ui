# Aptiv Design System

## Overview

**Aptiv** is a global automotive technology company focused on making vehicles safer, greener, and more connected. Their brand embodies precision engineering, innovation, and strength. This design system covers:

1. **Aptiv Brand** — the corporate visual identity (colors, type, logos, presentation templates)
2. **VSDA Deep Agent** — an internal AI chat interface product (deep agent orchestration UI built on Next.js + LangGraph)

---

## Where to look

- [Application tokens, Formular and motion](../src/app/globals.css) and [Tailwind configuration](../tailwind.config.mjs)
- [Logo files](../public/assets/) in color, black, white and reversed orange versions
- [UI primitives](../src/components/ui/), [app components](../src/app/components/) and [chat shell](../src/app/page.tsx)

The original brand references included the Aptiv Master and Geo PowerPoint themes
and palette screenshots. Those files and the standalone prototype kit are external
to this repository. The slide guidance below applies to presentations.

## CONTENT FUNDAMENTALS

### Tone & Voice

- **Professional, precise, direct.** Aptiv communicates authority without jargon.
- Headlines are **compelling and concise** — never padded. Sentence case for body, ALL CAPS for certain display headings in slides.
- Copy is **third-person brand** in marketing contexts ("Aptiv delivers…") and **second-person instructional** in product/UI contexts ("Sign in to your account").
- **No emoji.** Aptiv is a serious B2B automotive technology brand.
- Numbers are used to drive impact: large stat callouts (e.g. "25th", "$7.4B", "21.9%") with orange labels beneath.
- **Aptiv Orange** is used sparingly as a text highlight to call out special words or phrases — never as decorative color.
- The product name in the app is **"VSDA Deep Agent"** — always use this full name in UI headers.

### Casing

- Slide headlines: Title Case or ALL CAPS (display treatment)
- UI labels: Sentence case
- Navigation items: Sentence case

---

## VISUAL FOUNDATIONS

### Colors

**Primary Palette:**

| Name             | Hex       | Usage                                                   |
| ---------------- | --------- | ------------------------------------------------------- |
| Aptiv Orange     | `#F84018` | Accent/highlight only — sparingly. Never as background. |
| Black            | `#000000` | Primary background, heavy type                          |
| Light Slate Blue | `#B7D1CF` | Precision accent, subtle backgrounds at 25% tint        |

**Secondary Palette:**

| Name            | Hex       |
| --------------- | --------- |
| Dark Turquoise  | `#006B63` |
| Night           | `#383942` |
| Dark Slate Blue | `#4E7C88` |
| Light Gray      | `#E5E1DA` |
| Dark Gray       | `#929D96` |
| Kiwi            | `#D9F28B` |
| Sky             | `#3BC6EB` |
| Turquoise       | `#00AC9E` |
| Sun             | `#FFA211` |
| Burnt Red       | `#CF3335` |
| True Blue       | `#6579E2` |
| Pink            | `#E21957` |

### Application colors

Use the semantic surface, foreground, border, primary and focus tokens defined
in the app stylesheet. Their values change between light and dark themes.

### Typography

- **Brand font:** Arial — used for all headings and body in slides and brand materials
- **App font**. Use the bundled Formular faces with the system fallbacks in `--font-family-base`.
- **Monospace (app):** `"SF Mono", Monaco, "Cascadia Code", "Roboto Mono", Consolas`
- **Slides**. Use 48-72px bold display type for headline slides. Application sizes come from the CSS and Tailwind type scales.

### Backgrounds

- **Black** is the dominant slide background. Strongly preferred over white for high-impact presentations.
- **Light Slate Blue** (`#B7D1CF`) used as a soft background for report covers and content variety.
- **White** used for print reports and lighter content slides.
- No gradients. No textures. Clean, flat backgrounds only.
- Photography used at full-bleed for image slides — dark/automotive subject matter, high contrast.

### Layout

- Slides use strict grid alignment with strong left-edge anchoring.
- Footer bar on all slides: presentation title | date | confidentiality | page number
- Orange dots flank the •APTIV• logo wordmark — always shown on slides.
- Content text flows left to right in a columnar layout.

### Interaction and components

Reuse [Button](../src/components/ui/button.tsx), [Popover](../src/components/ui/popover.tsx)
and [Tooltip](../src/components/ui/tooltip.tsx) for shared focus, press and menu behavior.
Keep keyboard actions immediate and honor reduced motion. Use the existing
card and border tokens with modest radii. Avoid colored left-border accents.

### Imagery

- Automotive photography: dark, dramatic, high contrast
- Subject matter: vehicles, interiors, circuit boards, autonomous systems
- Color grading: cool-to-neutral, occasionally warm/amber for interior shots
- Never illustrative or cartoon-style

---

## VISUAL FOUNDATIONS — App-Specific Notes

The VSDA Deep Agent UI currently uses a **teal primary** (`#2F6868`) that is inspired by the Aptiv Light Slate Blue / Dark Turquoise brand colors but is NOT the official Aptiv Orange accent. This is intentional — a utility product surfaces teal for actions (less jarring than orange), while reserving orange for brand touchpoints like the logo.

---

## ICONOGRAPHY

- **Icon library:** [Lucide Icons](https://lucide.dev/) — used throughout the VSDA Deep Agent app
- Style: 16–20px, stroke-based (`size={16}` or `size={20}`), `currentColor` stroke
- No icon font, no emoji, no PNG icons
- Key icons used: `Settings`, `MessagesSquare`, `SquarePen`, `Key`, `Users`, `Square`, `ArrowUp`, `CheckCircle`, `Clock`, `Circle`, `FileIcon`, `Loader2`
- Import icons from the installed `lucide-react` package.
