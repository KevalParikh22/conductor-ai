# Sanchalak brand

**Sanchalak** (संचालक, Sanskrit/Hindi: the conductor who runs the whole show). Your lead coding agent plans and reviews; Sanchalak hands the work to many cheaper agents, runs them in parallel worktrees, and counts only the results that pass their checks.

Always written in lowercase in the logo. In running text write **Sanchalak**; the CLI command is `sanchalak`.

## The mark

<img src="mark.svg" width="64" alt="Sanchalak mark">

**Cue.** A square lead (your main agent) holds a baton that points into an arc of three dots (the workers): a conductor giving a cue. The square and the baton come from the "dispatch" idea of one lead fanning work out; the baton and the dots come from "cadence", the beats a conductor keeps. It works in one colour, and its silhouette survives at 16 px.

The app icon, **Cue Tile**, is the same glyph in solid white on a rounded brand-colour tile, so it looks the same on any background.

Geometry (32-unit grid): lead square 7×7 at (3, 22), corner radius 1.4; baton from (8.5, 23.5) to (16, 16), stroke 3.2, round caps; dots radius 2.9 on a radius-10 arc around (16, 16) at 0°, 45° and 90°.

- Drawn on a 32-unit grid, one colour, no gradients.
- Minimum size 16 px. Below 24 px use `icon.svg`/`icon-*.png` (the mark on the brand tile).
- Clear space around the mark and the lockup: a quarter of the mark's height on every side.
- Don't rotate, outline, add effects or recolour parts of it. The only container is the Cue Tile.

## Files

| File | Use |
|---|---|
| `logo.svg` | Primary lockup (mark + wordmark) on light backgrounds |
| `logo-dark.svg` | Lockup on dark backgrounds |
| `logo-mono.svg` | One colour (ink); for print, stamps, embossing |
| `mark.svg` | The mark alone, brand colour (Cue) |
| `icon.svg` | App icon and favicon (Cue Tile) |
| `icon.png`, `icon-512.png`, `icon-192.png`, `icon-32.png`, `icon-16.png` | Raster icon (transparent corners) |
| `wordmark.svg` | The wordmark alone |

The wordmark is hand-drawn monoline geometric lowercase (no font needed), in the same stroke logic as the mark. Don't retype it in a font.

## Colour

One brand colour, one accent, neutrals and three status colours. Contrast is WCAG 2.1 against the page background (`bg`) and the raised surface (`surface`); 4.5:1 is AA for body text, 3:1 for large text and UI shapes.

| Token | Light | Dark | Use |
|---|---|---|---|
| `brand` | `#E5461A` | `#FF5A26` | Logo, primary button fill, focus ring. Not for small text in light mode. |
| `brand-text` | `#C2380E` | `#FF7A4D` | Brand-coloured text and links |
| `accent` | `#4453C9` | `#8F9BFF` | Secondary highlights, info, selected state |
| `bg` | `#FFFFFF` | `#0F1113` | Page |
| `surface` | `#F5F6F4` | `#181B1E` | Cards, panels, code |
| `border` | `#D7DBD4` | `#2C3136` | Hairlines, dividers |
| `text` | `#14161A` | `#E9EBE7` | Body text |
| `muted` | `#5A6068` | `#9AA1A8` | Secondary text |
| `success` | `#1A7F37` | `#3FB950` | Passed verify, merged |
| `warning` | `#946200` | `#D29922` | Retry, partial |
| `danger` | `#C8232C` | `#F85149` | Failed, blocked |

Contrast ratios (all checked with the WCAG 2.1 relative-luminance formula):

| Token | Light on bg | Light on surface | Dark on bg | Dark on surface |
|---|---|---|---|---|
| `text` | 18.11 ✓ | 16.71 ✓ | 15.77 ✓ | 14.41 ✓ |
| `muted` | 6.35 ✓ | 5.86 ✓ | 7.24 ✓ | 6.62 ✓ |
| `brand-text` | 5.43 ✓ | 5.01 ✓ | 7.34 ✓ | 6.71 ✓ |
| `accent` | 6.31 ✓ | 5.82 ✓ | 7.48 ✓ | 6.84 ✓ |
| `success` | 5.08 ✓ | 4.68 ✓ | 7.45 ✓ | 6.81 ✓ |
| `warning` | 5.24 ✓ | 4.84 ✓ | 7.50 ✓ | 6.85 ✓ |
| `danger` | 5.63 ✓ | 5.19 ✓ | 5.64 ✓ | 5.16 ✓ |
| `brand` (shapes, 3:1) | 4.02 ✓ | 3.71 ✓ | 6.07 ✓ | 5.55 ✓ |

Button text: white on `brand-text` 5.43:1 and white on `accent` 6.31:1 in light mode; `bg` on `brand` 6.07:1 and `bg` on `accent` 7.48:1 in dark mode. In light mode the primary button fill is `brand-text`, not `brand`, so its white label passes AA.

## Type

| Role | Font | Licence | Fallback |
|---|---|---|---|
| UI and docs | **Geist** (400, 500, 600) | SIL Open Font License 1.1 | `Inter, ui-sans-serif, system-ui, sans-serif` |
| Code, CLI output, numbers in tables | **Geist Mono** (400, 500) | SIL Open Font License 1.1 | `"JetBrains Mono", ui-monospace, monospace` |

Both are on Google Fonts and npm (`geist`). Headings 600 with `letter-spacing: -0.02em`; body 400 at 15–16 px; uppercase labels in Geist Mono 500 with `letter-spacing: 0.08em`. Devanagari, when used (for example संचालक under the wordmark on the website), is **Noto Sans Devanagari** 500 (OFL).

## Voice

Plain, specific, active. Say what happened and what to do next ("3 of 4 tasks passed verify; T2 failed `npm test`, run `sanchalak retry T2`"). No hype words.

## Regenerating

Every file here is hand-written SVG; the PNGs are `icon.svg` rasterised with headless Chrome at each size:

```bash
google-chrome --headless=new --default-background-color=00000000 --window-size=600,600 --screenshot=out.png icon-512.html
```

where the HTML holds `<img src="icon.svg" width="512">`; crop the top-left 512×512.
