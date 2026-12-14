# Aptiv visual identity and voice

Page numbers refer to the [v5 guide in the local catalog](../library.html?q=BrandGuidelines_2023). See [source priority and file names](sources.md). Use [the interactive specimens](../index.html) alongside this guide.

## Message and voice

V5 pp. 2–6 describe the role of engineering, testing and execution in making mobility safer, greener and more connected. Page 6 gives internal strategic context. Write original public copy for the intended audience. The internal video process, PDF pp. 5–6, gives the writing guidance.

- Start with the change a reader can observe. Explain how it works, then give the evidence. Use plain words, active verbs and a confident, realistic tone.
- For customer communications, write for both the engineer checking accuracy and the buyer learning the subject. Expand unfamiliar abbreviations on first use. Qualify numbers by source, date and scope. Never take a placeholder statistic from a deck as a claim.
- In product UI, name the action and its object. Use sentence case and address the reader directly. Keep the full product name **VSDA Deep Agent** in product headers.
- Example editorial headline — **How vehicles share sensor data**. Example UI action — **Download report**. Example recovery — **The file is too large. Choose a file under 10 MB.** Use the actual product limit.

## Logo · pp. 8–12

The wordmark and the two points form a single piece of artwork. Use the [supplied files](../assets/originals.json). The matching PNG has the same stem as the SVG.

| Background or production need | Screen master                                                  | Treatment                          |
| ----------------------------- | -------------------------------------------------------------- | ---------------------------------- |
| White or light                | [Color](../assets/logos/aptiv_logo_color_rgb.svg)              | Black lettering with orange points |
| Black or dark                 | [Reverse color](../assets/logos/aptiv_logo_rev_orange_rgb.svg) | White lettering with orange points |
| One ink on light              | [Black](../assets/logos/aptiv_logo_blk_rgb.svg)                | Solid black                        |
| One ink on dark               | [White](../assets/logos/aptiv_logo_rev_rgb.svg)                | Solid white                        |

Measure the visible mark. Minimum width is **76 px** on screen or **0.75 in / 1.9 cm** in general print. Reserve at least **half the logo height** on each side. Allow for padding already in the file. Use top left, bottom left or bottom right. Center only on covers, digital splash pages, vertical banners or logo-only horizontal banners.

Keep the original geometry, spacing, colors and contrast. Avoid tinting, shadows, outlines, distortion, new taglines, retyping or separating the points. On photos, change the placement or add a legible black or white field. Use the print-specific AI or EPS from [Logo Pack](../library.html?group=Logo%20Pack) for press work.

## Palette · pp. 13–17

| Primary          | Digital   | Intent                                                | Coated                   | Uncoated           |
| ---------------- | --------- | ----------------------------------------------------- | ------------------------ | ------------------ |
| Black            | `#000000` | Strength, type and broad fields                       | K100                     | K100               |
| Light Slate Blue | `#B7D1CF` | Precision, accent, occasional field                   | 2204 C · 33-5-12-2       | 2204 U · 33-5-13-2 |
| Aptiv Orange     | `#F84018` | Significant emphasis, small shapes, points or strokes | Bright Red C · 0-79-96-0 | 172 U · 0-68-89-0  |

Use white as the neutral ground or reversed text. The 25% Light Slate Blue tint on white rounds to `#EDF4F3` in this kit. Large black print areas may require a rich black formula from the printer. Reserve orange for specific emphasis. Never use it for backgrounds, filled buttons or large color blocks. On white it falls below the digital kit’s 4.5 to 1 text target. Use black type with an orange stroke or place the highlight on black.

| Secondary       | HEX       | Secondary  | HEX       |
| --------------- | --------- | ---------- | --------- |
| Dark Turquoise  | `#006B63` | Night      | `#383942` |
| Dark Slate Blue | `#4E7C88` | Light Gray | `#E5E1DA` |
| Dark Gray       | `#929D96` | Kiwi       | `#D9F28B` |
| Sky             | `#3BC6EB` | Turquoise  | `#00AC9E` |
| Sun             | `#FFA211` | Burnt Red  | `#CF3335` |
| True Blue       | `#6579E2` | Pink       | `#E21957` |

Start with neutral fields and use secondary colors selectively in data, graphics and backgrounds. Shorter pieces need fewer hues. Grade data tints in 10% steps. Check the [palette inspector](../index.html#color) or [token data](../assets/design-tokens.json) for stock-specific Pantone and CMYK recipes. V5 gives only a coated recipe for Pink. White has no listed ink recipe. Leave missing recipes unspecified.

## Typography and grid · pp. 18–19, 33

- **Formular Light** carries everyday copy. **Formular Bold** carries main headlines and emphasis. Small text can use Regular in place of Light. Limit a composition to two contrasting weights. Arial is the substitute and the native presentation face.
- Set leading to 130% of type size, such as 10 pt on 13 pt. Left-align copy. Use title case for short headlines and sentence case for long headlines and body text. Use small caps for eyebrows. Reserve widely tracked capitals and centered type for sparse covers and splash pages.
- Start with a **12 × 12 grid**. Divide by two, three, four or six. Align text, rectangular imagery, captions and data labels to common edges.

| Format    | Gutter in either orientation | Narrow three-panel gutter |
| --------- | ---------------------------- | ------------------------- |
| US Letter | 0.125 in                     | 0.0625 in                 |
| A4        | 3 mm                         | 1.5 mm                    |

## Points, pictograms and patterns · pp. 20–26, 29–32

A point introduces an idea from the left or guides the reader onward from the right. Keep it an orange circle or half-circle with one diameter of breathing room. Size it to the headline cap height or quarter increments of logo height. Align with the start or end of the block. For a display image, center the point on one corner, diagonally across from the logo.

With a logo, use at most one additional point. Without a logo, a pair can share a horizontal or vertical centerline. Avoid decorative scatter, stretched shapes, enclosed text, placement beside ragged text and oversized circles.

Use the [original pictograms](../library.html?group=Aptiv%20Icons&type=svg). Retain one line weight, rounded ends and two colors at most. Monochrome versions use black, gray or white. Avoid gradients and low contrast. V5 p. 29 directs requests for new pictograms to Brand Standards.

For a pattern, repeat equal circles on a square grid aligned to the page grid. Choose one of black, white, Light Slate Blue or Dark Gray. Remove circles that compete with photos, text or logo clear space. Keep patterns free of orange.

## Charts · pp. 16, 27–28

Use fine black or gray rules with secondary series colors. Balance straight and curved shapes, lines and fills. Overlap fills with multiply where appropriate. Keep chart lettering in Formular or Arial. Omit gradients, shadows, ornamental illustrations, heavy strokes and solid orange circles.

For digital charts, use `--aptiv-chart-a` through `-d` from the active theme. Pair colors with direct labels, symbols or line styles. Include units, timeframe and a readable data table or text equivalent. Use the fewest series that answer the question. The palette sequence is a local starting point.
