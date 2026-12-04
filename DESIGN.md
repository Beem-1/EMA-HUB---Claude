# EMA Hub — Design System & Craft Rules (`DESIGN.md`)

> Before building or changing UI in `web-dashboard/` or `mobile-app/`, read this document.

## 1. Philosophy: Apple Fluidity + Emil Kowalski Craft
- **Direct response**: Interactive controls respond on pointer-down (`:active { transform: scale(0.97) }`, `90ms` in, `160ms var(--ease-out)` out).
- **Restraint over decoration**: Frequency gates every animation:
  - **100+/day & keyboard-initiated** (`⌘K` Command Palette, table rows, core navigation): **zero** entrance/exit animation.
  - **Tens/day** (hover highlights, segmented switches): near-imperceptible or subtle compositor transitions (`≤ 240ms`).
  - **Occasional** (popovers, modals, drawers, toasts): `160–340ms` with custom easing or critically damped springs (`bounce: 0`).
  - **Rare / first-run** (empty states): subtle non-uniform stagger (`≤ 280ms` total).
- **Functional data stays still**: Never animate chart path-drawing or data rows users are reading or comparing.

## 2. Tokens & Color
- **Single source of truth**: Edit [design-tokens/tokens.json](file:///Users/behm/Downloads/Virallinen%20EMA%20HUB%20-%20ANTIGRAVITY/design-tokens/tokens.json), then run `node scripts/build-tokens.mjs`.
- **Zero hardcoded hex colors** in `web-dashboard/src/` or `mobile-app/` (enforced by `node scripts/lint-tokens.mjs`).
- **Perceptual color mixing**: Always use `color-mix(in oklab, ...)` — never `in srgb`.
- **Zero-FOUC theming**: `layout.tsx` sets `viewport.colorScheme = 'light dark'` and runs a synchronous `<head>` script setting `data-theme` and `data-density` before first paint.

## 3. Translucent Materials & Layered Depth
- **Frosted Chrome**: Sticky top bar uses `var(--chrome-glass)` + `backdrop-filter: blur(20px) saturate(180%)` with scroll-aware bottom hairline/shadow.
- **Popovers & Drawers**: Use `var(--popover-glass)` / `var(--drawer-glass)` with `var(--shadow-popover)` / `var(--shadow-floating)`.
- **3-Layer Shadows**: Light mode combines contact + ambient + hairline ring; Dark mode pairs deep ambient shadow with a top specular edge (`inset 0 1px 0`). Never animate `box-shadow`.

## 4. Optical Typography
- **Size-specific tracking**: Display (`--tracking-display: -0.032em`), H1 (`-0.026em`), H2 (`-0.02em`), H3 (`-0.014em`), Body (`0em`), Caps (`+0.06em`).
- **Leading**: Unitless inverse scale (`1.08` display → `1.2` heading → `1.5` body).
- **Stability**: `font-size-adjust: from-font` prevents font-swap CLS; `font-variant-numeric: tabular-nums` on all counts, percentages, and timestamps; `text-wrap: balance` on headings/`th` and `text-wrap: pretty` on prose.

## 5. Motion, Primitives & Accessibility
- **Approved curves**: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`. Never use `ease-in` or `transition: all`.
- **Entrances**: Never animate from `scale(0)` — start from `scale(0.96)` + `opacity: 0`. Popovers/menus/tooltips use `transform-origin: var(--transform-origin)`.
- **Curated primitives**: Use Base UI (`Popover`, `ActionMenu`, `SelectField`, `Switch`, `Tooltip`, `Dialog`/`AlertDialog`), `Sonner` (toasts with Undo), `Motion` (`SegmentedControl`, `InspectorDrawer`, `AnimatePresence mode="popLayout"`), `cmdk` (`CommandPalette`), `NumberFlow` (live KPIs), and `HoldToConfirmButton` (asymmetric `clip-path` destructive confirmations).
- **Accessibility**: Always gate hover effects in `@media (hover: hover) and (pointer: fine)` and honor `prefers-reduced-motion: reduce` (opacity crossfades, no movement), `prefers-reduced-transparency: reduce`, and `prefers-contrast: more`.
