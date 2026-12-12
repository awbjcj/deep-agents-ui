# Aptiv Design System

Open the [interactive guide](index.html) directly in a browser. Compare four logo variants, copy HEX, RGB, CSS or print values, edit a type specimen, download pictograms and try the VSDA components. The [token explorer](index.html#tokens) shows light and dark values side by side. The [asset library](library.html) searches the local archive by name, collection and format.

This kit interprets **Aptiv Brand Guidelines, version 5, December 15, 2023**, the latest edition in the supplied folder. It also includes a local digital component system for VSDA Deep Agent. The component sizes, state colors, responsive rules and dark theme are implementation choices. The application imports the generated colors, typography, sizing and motion tokens in [globals.css](../src/app/globals.css).

## Find a rule or asset

| Need                                                                                                       | Reference                                          |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Voice, logo, color, typography, grid, points, patterns and charts                                          | [Identity](references/identity.md)                 |
| PowerPoint layout and type map, Word, print, social, photography, video, signage, vehicles and co-branding | [Channels](references/channels.md)                 |
| Light and dark tokens, CSS, Tailwind, shadcn/ui and component states                                       | [Components](references/components.md)             |
| File names, evidence, local additions and source priority                                                  | [Source map](references/sources.md)                |
| Four logo pairs, six pictograms and a vehicle photo with file hashes                                       | [Original artwork manifest](assets/originals.json) |
| Agent workflow                                                                                             | [Aptiv design skill](SKILL.md)                     |

## Local skills

Use this repository kit as the single source for the application and the Aptiv design skill. Link personal skill directories to this folder and point project guides here directly. Keep only one skill registration in each tool. After an archive change, sync this kit once. If you move this checkout, update the personal links.

## Use the kit

Import [design-tokens.css](assets/design-tokens.css) before [components.css](assets/components.css). Place the theme attribute on the containing element. Use `data-aptiv="dark"` for a dark section.

```html
<link
  rel="stylesheet"
  href="assets/design-tokens.css"
/>
<link
  rel="stylesheet"
  href="assets/components.css"
/>
<section
  data-aptiv="light"
  class="ap-ui"
>
  <label class="ap-label"
    >Project name
    <input
      class="ap-field"
      required
  /></label>
  <button
    type="button"
    class="ap-button"
  >
    Save project
  </button>
</section>
```

The [JSON source](assets/design-tokens.json) defines primitives, semantic aliases, dark overrides and component aliases. The CSS uses the `--aptiv-` prefix. The [Tailwind v4 bridge](assets/tailwind.css) is optional. The preview uses the two existing Formular webfonts in the repository and falls back to Arial. Use licensed fonts in the destination project.

## Maintain the local library

Run from this directory with Node.js 20 or newer. The prepared library works without a server. The first command rebuilds the local collection from the original archive and refreshes the bundled artwork. It reads the complete folder, which can hydrate cloud files.

```powershell
$brands = Join-Path $HOME 'OneDrive - Aptiv/Desktop/WJJ/MISC/Brands'
node scripts/library.mjs sync $brands
node scripts/library.mjs search "Master Instructions"
node scripts/library.mjs search "Vehicle Data"
node scripts/library.mjs search "03_Technology Intelligent Edge"
node scripts/library.mjs verify
```

The library can also use `APTIV_BRANDS_DIR`. The browser and CLI show one result per SHA-256 digest. Search any original name or path, including alternate locations. Most photographs, backgrounds, social assets and overview decks open from the source folder.

Place additional SVGs and icon decks in `local/files/Aptiv Icons/` and run sync. It scans subfolders, preserves local originals and lists different versions separately. Keep a backup of your additions because Git ignores `local/`. Other working copies are refreshed from Brands.

## Maintain the tokens

Edit the JSON, regenerate both outputs and run the checks. The generator verifies the alias layers and light/dark contrast pairs. The browser check uses the repository's Playwright and axe-core dependencies.

```powershell
node scripts/tokens.mjs
node scripts/tokens.mjs --check
node scripts/check.mjs
```

The [Technology collection](library.html?group=Aptiv%20Icons&type=svg&q=03_Technology) includes 90 locally supplied SVGs. See [source coverage](references/sources.md) for the breakdown.
