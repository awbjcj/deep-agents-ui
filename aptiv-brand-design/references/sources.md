# Source map

Paths below are relative to the user-supplied **Brands** folder. The default Windows location is `%USERPROFILE%\OneDrive - Aptiv\Desktop\WJJ\MISC\Brands`. The [library](../library.html) and `node scripts/library.mjs search <terms>` resolve paths containing spaces, accents and invisible characters. Run commands in the kit directory. See [maintenance](../README.md) to change roots.

## Authority

1. **Guidelines folder/Aptiv_BrandGuidelines_2023_12_23.pdf**, v5, dated December 15, 2023 on the cover. Use the page text and diagrams for corporate identity. This is the most recent brand guide in this collection. **Aptiv_Brand_Guidelines_10_2021.pdf** is v4, a historical comparison.
2. **Logo Pack/Aptiv_Logo_Instructions.pdf** defines medium, format and stock. Preserve the bytes of supplied art. **Templates/Powerpoint/Aptiv_Master_Theme With Instructions.pptx** controls PowerPoint implementation. Its native theme includes `F74018` and `B6D0CF` for accents 1–2. Keep those values inside the native master. V5 specifies `F84018` and `B7D1CF` for digital identity.
3. Apply specialist guides in their own context. Use observed presentations and photos as examples. Dates, product claims and policies in archival files may have changed.
4. The product UI, spacing, control states and token names are local decisions. The app references live in `src/app/globals.css`, `tailwind.config.mjs`, `public/fonts/` and `public/assets/` in deep-agents-ui. No font binaries were supplied in Brands.

## Find the evidence

| Question                                           | Source and location                                                                                                              |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Brand purpose and internal narrative               | V5 pp. 2–6                                                                                                                       |
| Voice and audience                                 | `Photo and Video Production/1_Aptiv_Video_Production_Internal_Process_2022.pdf`, actual PDF pp. 5–6                              |
| Logo versions, size, space and placement           | V5 pp. 8–12 and Logo Pack instructions p. 1                                                                                      |
| Primary, secondary, ink formulas, examples         | V5 pp. 13–17                                                                                                                     |
| Type and grid                                      | V5 pp. 18–19 and 33                                                                                                              |
| Graphic points, data, pictograms, patterns         | V5 pp. 20–26, 27–28, 29–30 and 31–32                                                                                             |
| Photography and video                              | V5 pp. 35–49. `Guidelines folder/Aptiv_Photography_and_Video_Guidelines_09_2021.pdf` is an earlier supplement.                   |
| Presentations and email                            | V5 pp. 51–52. Instructional PPTX slides 1–5, examples 6–48.                                                                      |
| Buildings, badges, apparel, vehicles, partnerships | V5 pp. 53–75. `Guidelines folder/2017 Aptiv Badge Guidelines.pdf` and `Site_Decor_Summary_March2019.pdf` cover specific layouts. |
| Business cards                                     | `Guidelines folder/Aptiv_Business_Card_Guidelines_180420.pdf`, pp. 1–3                                                           |
| Social                                             | `Social Media/Social Media Policy/Aptiv_Print_SocialMediaPolicy_English.pdf`, pp. 1–3, plus localized policies                   |

## Inventory at import

| Folder                     | Files | Contents                                                                     |
| -------------------------- | ----: | ---------------------------------------------------------------------------- |
| Guidelines folder          |     6 | Brand editions and specialist PDFs                                           |
| Logo Pack                  |    40 | RGB, CMYK, spot, print archive and instructions                              |
| Aptiv Icons                |   216 | 212 standalone SVGs, PowerPoint library, one shortcut and two error logs     |
| Aptiv Images               |   280 | General 224, Vehicles 44, Office 7, People 5                                 |
| Templates                  |    77 | 3 PowerPoint decks, 4 Word templates, Teams, desktop and holiday art         |
| Overview presentations     |     2 | `Aptiv Overview 2025.pptx` and `2025_10_01_Connection Systems Overview.pptx` |
| Photo and Video Production |     7 | Process, two talent forms, brief, shot list, storyboard, checklist           |
| Social Media               |    96 | 79 images and 17 policy files                                                |
| sm                         |    15 | Additional image files, context unspecified                                  |
| Root                       |     3 | Two shortcuts and an Outlook template                                        |

The **742 archive files** total 2,691,522,323 bytes. The [portable manifest](../assets/originals.json) identifies 15 unmodified originals. Shortcuts, Outlook files and historical error logs are indexed as files only. An entry in the archive does not establish publication rights.

## Local additions and duplicates

The [Technology collection](../library.html?group=Aptiv%20Icons&type=svg&q=03_Technology) is supplied directly under `local/files/Aptiv Icons/03_Technology/`. It adds 70 top-level pictograms, 12 End Markets, 4 Intelligent Edge and 4 Secular Trends SVGs. Together with the 212 from Brands, the library contains **302 unique standalone pictograms**. The two error logs describe the earlier archive export.

The [icon decks](../library.html?group=Aptiv%20Icons&type=pptx) include both the original 2024 file and a locally supplied 2026 revision of `Aptiv_Icons_Library.pptx`. The latter is labeled **Local source**. Both have five slides with 163 embedded SVGs.

The combined inventory covers 833 sources. Grouping by SHA-256 yields **799 distinct files**. Search by any path or expand **Other locations** for the 34 identical image pairs. Sync treats local SVGs and icon decks as additional sources and preserves both versions when a name matches but the bytes differ.

## Source integrity

The [sync script](../scripts/library.mjs) stores hashes and relative paths in `local/catalog.js`. Entries marked `local` resolve through their kit-relative `copy` path. Other sources resolve relative to Brands. Only the local catalog contains the resolved machine root. Re-run verification after source updates. Keep one-off exports outside the managed directories.
