---
name: Herald Dashboard
description: A chequebook for money the Provider's own Signer controls.
colors:
  paper: "#f4f7fb"
  card: "#ffffff"
  foreground: "#0e1e3d"
  ink: "#0a2a66"
  link: "#0058d6"
  primary: "#006aff"
  primary-foreground: "#ffffff"
  guilloche: "#c8d6ee"
  secondary: "#e9eff8"
  muted: "#edf2f9"
  muted-foreground: "#56657f"
  accent: "#e6eefb"
  border: "#d9e2f0"
  input: "#cdd8ea"
  destructive: "#c0262d"
  success: "#0f7b53"
  warning: "#865f00"
  paper-dark: "#0b1020"
  card-dark: "#111a30"
  popover-dark: "#141e37"
  foreground-dark: "#e3e9f5"
  ink-dark: "#dbe6fb"
  link-dark: "#6aa6ff"
  primary-dark: "#1f7bff"
  ring-dark: "#3d8bff"
  guilloche-dark: "#23335a"
  secondary-dark: "#1a2540"
  muted-dark: "#162039"
  muted-foreground-dark: "#97a5c1"
  accent-dark: "#1a2747"
  border-dark: "#22304f"
  input-dark: "#2a3a5e"
  destructive-dark: "#ff6b70"
  success-dark: "#43c28f"
  success-foreground-dark: "#04140d"
  warning-dark: "#e3bd66"
  warning-foreground-dark: "#1d1200"
typography:
  display:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "clamp(3.25rem, 7vw, 5.5rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: '"lnum", "tnum"'
  figure-lg:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "clamp(2.5rem, 5vw, 3.25rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontFeature: '"lnum", "tnum"'
  figure-md:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "2.5rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: '"lnum", "tnum"'
  figure:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: '"lnum", "tnum"'
  headline:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  headline-sm:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 500
    lineHeight: 1.25
  title-dialog:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: 1.25
  title:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  cheque-legend:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
  body-lead:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.625
  body:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  helper:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  nav:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.5
  micr:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 400
    letterSpacing: "0.14em"
    fontFeature: '"liga" 0, "calt" 0'
  agent-name:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 500
    letterSpacing: "0em"
  stamp:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 700
    letterSpacing: "0.18em"
rounded:
  icon: "4px"
  mark: "5px"
  sm: "6.3px"
  md: "8.4px"
  lg: "10.5px"
  frame: "10px"
  xl: "14px"
  full: "9999px"
spacing:
  hairline: "1px"
  cheque-frame-inset: "10px"
  card: "20px"
  page-x-mobile: "20px"
  page-x: "32px"
  cheque: "28px"
  cheque-wide: "36px"
  page-top: "40px"
  section: "48px"
  page-bottom: "96px"
  container: "1200px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-primary-cta:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.nav}"
    rounded: "{rounded.lg}"
    padding: "0 20px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 16px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.muted}"
  input:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
    height: "32px"
  input-recipient:
    textColor: "{colors.ink}"
    typography: "{typography.micr}"
    rounded: "{rounded.lg}"
    height: "40px"
  nav-tab:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.nav}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "64px"
  nav-tab-active:
    textColor: "{colors.ink}"
  environment-badge-testnet:
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  environment-badge-mainnet:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
  cheque-panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "{spacing.cheque-wide}"
  agent-slot:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "{spacing.card}"
  agent-slot-active:
    backgroundColor: "{colors.accent}"
  segmented:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.lg}"
    padding: "2px"
    height: "36px"
  segmented-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  stamp:
    textColor: "{colors.success}"
    typography: "{typography.stamp}"
    rounded: "{rounded.mark}"
    padding: "4px 10px"
  soon-pill:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  tooltip:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
---

# Design System: Herald Dashboard

## Overview

**Creative North Star: "The Cheque"**

The dashboard is a chequebook for money the Provider's own Signer controls. Each Balance is printed like the face of a cheque, in large intaglio-navy Spectral figures over a hairline rule, framed by a guilloche line pattern and a security rosette. The Approval is the signature on that cheque: a per-Signer ink flourish drawn on the Signer line, then an APPROVED stamp pressed over its tail. The system rejects the dark developer console with grey stat cards and sparklines.

Everything else is quiet instrument paper. Light mode is cool paper with white panels, and dark mode is deep night navy with slightly lifted navy panels. Panels are drawn with 1px rules and a 14px corner, and depth comes from tone and lines, not shadows. Density is low and readable from across a room: one figure per cheque, one primary action per cheque, generous section gaps, and short task-led copy.

Three faces carry three jobs. Spectral sets headings and headline figures. Figtree sets all UI text. JetBrains Mono, tracked wide like a MICR line, sets addresses and hashes. Josefin Sans appears only as outlined glyphs inside the wordmark SVG.

**Key Characteristics:**

- One Balance per cheque, with no chain split anywhere a Balance is shown.
- Intaglio navy for figures and headings; logo blue only for actions; a darker link blue for text links.
- Guilloche hairlines and a rosette seal drawn as SVG, only on instrument panels.
- A per-Signer signature flourish on a 1px Signer line, and a rotated mono stamp for Withdrawal status.
- Flat 1px-ruled panels at 14px radius; shadows only on floating overlays.
- Short ease-out fades, one stroke-draw, one stamp. No bounce, no loops.
- All navigation in the header; no sidebar.

**The One Balance Rule.** A Balance is always one figure in USD. Chains appear only where money leaves (the Withdrawal's "To" chain), in the collapsed "What your wallet signs" detail, in Withdrawal history as "on <chain>", and as a small chain logo in a Payment's Transaction cell.

## Colors

A two-blue palette on cool paper: intaglio navy for what you read, logo blue for what you press.

### Primary

- **Herald Signal Blue** (`primary`, light; `primary-dark`, dark): the logo's blue. Used only for primary action fills (Withdraw, Review Withdrawal, Create Agent, Create API key), the focus ring, the caret, and the text-selection tint at 22%. Hover drops it to 80%.
- **Cheque Link Blue** (`link`, light; `link-dark`, dark): text links, Copy buttons, explorer links, and the "Sign in your wallet" prompt. It is darker than Signal Blue in light mode so 13-15px text passes AA on paper.

### Secondary

- **Intaglio Navy** (`ink`, light; `ink-dark`, dark): every figure, heading, Agent name, MICR address, the tab underline, the segmented thumb, the chart bars, the signature stroke and the Signer seal. In dark mode it inverts to a pale blue-white so the figures stay the brightest thing on the page.

### Tertiary

- **Guilloche Hairline** (`guilloche`, light; `guilloche-dark`, dark): the guilloche pattern, the rosette seal, the inner cheque frame, and the scrollbar thumb. Never used for text.

### Neutral

- **Cool Paper** (`paper`, light) / **Night Navy** (`paper-dark`): the page ground and the sticky header at 95%.
- **Instrument White** (`card`) / **Panel Navy** (`card-dark`): panels, cards, the cheque face. Popovers are white in light and `popover-dark` in dark.
- **Deep Ink Text** (`foreground`, light; `foreground-dark`, dark): running UI text that is not a figure or heading. Tooltips invert it into their background.
- **Slate Note** (`muted-foreground`, light; `muted-foreground-dark`, dark): labels, helper text, table headers, inactive tabs, timestamps.
- **Rule Blue-Grey** (`border`, light; `border-dark`, dark): every 1px panel border, table divider and header rule. `input` and `input-dark` are the slightly stronger field strokes.
- **Washes** (`secondary`, `muted`, `accent` and their dark twins): segmented track, monogram fills, row hover (accent at 40%), menu hover, the selected Agent slot tint.

### Status

- **Settled Green** (`success`, `success-dark`), **Caution Ochre** (`warning`, `warning-dark`) and **Void Red** (`destructive`, `destructive-dark`): status text, stamp borders at 40%, the mainnet dot, warning and danger notices. In dark mode the foreground on a success or warning fill switches to `success-foreground-dark` and `warning-foreground-dark`.

**The Blue Has One Job Rule.** Signal Blue fills actions and nothing else. Headings, figures, chart bars and selected states are Intaglio Navy; text links are Cheque Link Blue.

**The Never By Colour Alone Rule.** Every status pairs its colour with a glyph and a word: a check for Completed, a cross for Failed, a pulsing-ring dot for Processing, a struck circle for Expired, a dashed circle for Awaiting approval.

## Typography

**Display Font:** Spectral 400, 500 and 400 italic (with ui-serif, Georgia)
**Body Font:** Figtree Variable (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono Variable (with ui-monospace)
**Wordmark only:** Josefin Sans, outlined inside the wordmark SVG

**Character:** Spectral gives the figures the engraved, banknote seriousness of a printed cheque. Figtree keeps the controls friendly and plain. The wide-tracked mono reads as the machine line along the bottom of a cheque.

### Hierarchy

- **Display** (Spectral 400, clamp(3.25rem, 7vw, 5.5rem), line-height 1, -0.02em, lining tabular figures): the one Balance on the Overview and Agent cheques.
- **Figure Large** (Spectral 400, clamp(2.5rem, 5vw, 3.25rem), line-height 1): "You send" on the Withdrawal cheque and the Withdraw "From" Balance.
- **Figure Medium** (Spectral 400, 2.5rem, line-height 1): the Payments received total on the Overview and Agent pages.
- **Figure** (Spectral 400, 2rem, line-height 1): Agent slot Balances.
- **Headline** (Spectral 500, 2rem, line-height 1.25, -0.02em): page titles.
- **Headline Small** (Spectral 500, 1.75rem): empty-state and sign-in step headings.
- **Title** (Spectral 500, 1.25rem, -0.01em): section headings, with an optional Figtree 14px muted count beside them ("Agents 2 of 3").
- **Dialog title** (Spectral 400, 1.375rem); **Group title** (Spectral 400, 19px) followed by a 1px ink/15 rule to the edge, for Withdraw's "From" and "To".
- **Cheque legend** (Spectral 400 italic, 15-17px): the printed words on an instrument: "Balance of", "Withdrawal", "Pay to the order of", and sign-in's promise titles.
- **Body Lead** (Figtree 400, 15px, line-height 1.625, max ~42rem): page descriptions.
- **Body** (Figtree 400, 14px): table cells, controls, list text. Tables use tabular numerals.
- **Helper** (Figtree 400, 13px, muted): field help, cheque notes, errors in context.
- **Label** (Figtree 400, 12px, muted, sentence case): field labels on cheques ("Receiving Address", "You send"), table headers, chart axes. 11px is reserved for the Signer caption and Soon pills.
- **Nav** (Figtree 500, 15px): header tabs and the primary CTA label.
- **MICR** (JetBrains Mono, 0.14em tracking, ligatures off): Receiving Addresses, Signer addresses, Buyer addresses and hashes, at 15px on cheques, 13px in tables, 12px in history. Shortened values show the full value in a mono tooltip.
- **Agent name** (JetBrains Mono 500, 14px, no extra tracking): `weather.xhrld.eth` wherever an Agent is named.
- **Stamp** (JetBrains Mono 700, 11px, 0.18em, uppercase): the Withdrawal status stamp only.

**The Three Faces Rule.** Spectral for headings and figures, Figtree for everything you operate, mono for anything a machine wrote. A Payments-page summary total that sits inside running text uses Figtree semibold tabular figures, not Spectral.

**The Amount Carries Its Unit Rule.** Every amount is printed with its unit in the same cell: "$14.20", "0.05 USDC", "≈ 0.00172 ETH".

## Layout

Pages sit in a centered 1200px container with 20px side padding on mobile and 32px from `sm`, 40px top and 96px bottom padding, and 48px between sections. Each page fades in over 300ms.

The header is the only navigation. It is a sticky 64px bar on paper at 95% with a backdrop blur and a 1px bottom rule. The wordmark sits left, the page tabs (Overview, Agents, Payments, Withdraw, API keys) are centered from `lg` (1024px), and the Environment badge and the Signer profile sit right. Below `lg` the tabs drop to a second 48px rail that scrolls horizontally, fades its edges with a mask when it overflows, and scrolls the active tab into view.

The Overview opens with the cheque taking two-thirds of the width (`2fr / 1fr` from `lg`) and Payments received in the remaining third. Below it sit the Agent roster as three equal slots (from `md`) and then Latest Payments beside Latest Withdrawals (`2fr / 1fr` from `xl`). Withdraw is a form column ("From", then "To") beside the Withdrawal cheque; below `lg` the cheque follows the form and a sticky bottom action bar (68px plus the safe-area inset) carries "You send" and a full-width "Review Withdrawal".

Sections put their heading outside the panel, on one baseline with the section's action link on the right. Gaps inside a cheque are 20-24px; card padding is 20px; cheque padding is 28px, or 36px from `sm`.

## Elevation & Depth

The system is flat. Depth comes from tonal layering (paper under white or navy panels) and 1px rules, with the guilloche adding texture only on instrument panels. Shadows appear only on things that float above the page.

### Shadow Vocabulary

- **Overlay lift** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)` plus a 1px ring of foreground at 10%): popovers, dropdown menus, select lists and comboboxes.
- **Sheet lift** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): the Withdrawal history sheet.
- **Chart tooltip lift** (`box-shadow: 0 6px 20px -8px rgb(10 42 102 / 0.35)`): the per-day readout above the Payments received bars.
- **Thumb contact** (`box-shadow: 0 1px 2px rgb(10 42 102 / 0.25)`): the ink thumb of the segmented control.

**The Flat Paper Rule.** Panels, cards and cheques never carry a shadow. A panel separates from the page by tone and a 1px border; a selected card separates by an ink border and an accent tint.

## Shapes

Corners are gently rounded and consistent. Panels, cards, cheques and notices use 14px. Buttons, inputs, selects and the segmented track use 10.5px, and menu items and tabs use 8.4px. The cheque's inner frame is a 1px guilloche line inset 10px with a 10px corner. Chain logos are 4-5px rounded squares, token logos are circles, and badges, the Environment badge, the profile trigger and Soon pills are full pills.

Lines do the structural work: 1px panel borders, 1px table dividers, a 1px ink/25 rule under every cheque figure, a 1px ink/40 Signer line, a 2px ink tab underline, a dashed 1px top line on the chart, and dashed borders for empty Agent slots and Soon pills.

## Components

### Buttons

Plain and confident: one filled blue button per cheque, everything else outlined or textual.

- **Shape:** 10.5px corners.
- **Primary:** Signal Blue fill with white Figtree 500 text, 32px by default. Cheque CTAs (Withdraw, Review Withdrawal, Continue on sign-in) are 44px tall with 20px side padding, 15px text and a trailing arrow where the action navigates. Dialog actions are 36px with 16px padding.
- **Hover / Focus / Active:** hover fades the fill to 80%. Focus draws a 3px ring at 50% plus a ring-coloured border. Press nudges down 1px, and cheque CTAs scale to 0.98.
- **Busy:** a signing or withdrawing button stays at full opacity with a spinner and `aria-busy`. Only truly disabled buttons drop to 50%.
- **Outline:** paper fill, 1px border, hover to the muted wash. Used for Cancel, Retry, View all and secondary navigation. Ghost and link variants exist for icon buttons and inline actions.
- **Destructive:** red text on a 10% red wash, used for Revoke.

### Cheque Face (signature component)

The instrument that carries a Balance or a Withdrawal.

- A white (or Panel Navy) panel at 14px radius, clipped, with the guilloche drawn over its whole face at 80% opacity (60% in dark) on Overview and Agent cheques and 70% (50% in dark) on the Withdrawal cheque.
- A 1px guilloche inner frame inset 10px.
- Top line: a Spectral italic legend ("Balance of" with the Agent picker, or "Withdrawal" over the Agent name in mono) and the date on the right in 12px tabular muted text.
- The figure in Display (or Figure Large on Withdraw) over a full-width 1px ink/25 rule.
- The Receiving Address as a MICR line with a Copy button, captioned "The same address on every chain".
- Footer: the Signer line bottom left and the Withdraw CTA bottom right.
- On Withdraw the cheque adds "Pay to the order of" over the recipient's MICR line, "Into <token> on <chain>" with logos, the quote rows ("Expected", "Receive at least", "Route: Powered by Uniswap Labs", "Approve before") and a collapsible "What your wallet signs · N Transfers" that lists per-chain Transfers.

### Guilloche

Fine security linework drawn as one SVG pattern, never a raster.

- A tile 840 by 270px repeats across the panel. It holds three bands of seven sine waves (offsets 45/135/225px, amplitudes 13/16/13px, periods 210/168/140px, each wave shifted 0.45 rad) at 75% opacity, and four long sweeps (amplitude 70px, period 840px) at 50%.
- Strokes are 0.6px in Guilloche Hairline.
- The rosette seal sits 176px in from the right edge: 36 ellipses at radius 128px every 5° and 24 at 74px every 7.5°, each squashed to 0.38 height, ringed at 132px and 26px. It sits on a knocked-out disc of the card colour at 88% so the pattern doesn't run through it. The seal hides below `sm`, and the sign-in panel draws the pattern without it.
- The pattern is fixed scale; it never stretches with the panel.

### Signature Stroke

The Approval, drawn as ink.

- A 190 by 32 flourish of 25 points joined by smooth cubic curves, jittered by up to ±2px horizontally and ±2.5px vertically from the first eight hex digits of the Signer address, so each Signer has their own mark.
- 1.6px Intaglio Navy, round caps and joins, non-scaling, 72% of the Signer line's width, sitting just above a 1px ink/40 baseline with "Signer 0x16D7…704b" (11px muted, address in MICR) under it.
- Static on the Overview and Agent cheques. On the Withdrawal cheque it is absent until the wallet signs, then ink-draws over 900ms on the quint ease-out. The history sheet shows it static at 35% opacity beside the stamp.

### Stamp

- An inline mono label, 11px bold, 0.18em tracking, uppercase, inside a 2px border with a 5px corner and a 1px outline 2px outside it at 30%, rotated -8°.
- Its tone sets text and border: success green, Link Blue for active, Intaglio Navy for neutral, red for failed, muted for expired; borders at 30-40%.
- It stamps in over 360ms on the expo ease-out (from 1.25 scale, 2px blur, transparent). On the Withdrawal cheque it waits 780ms so it lands after the signature, overlapping only the stroke's last stretch.

### Status Mark

Inline status in lists and tables: a 12px SVG glyph plus the word, 14px Figtree 500, in the tone colour. "Processing (1/2)" and "Completed (1/2)" carry Transfer counts.

### Chips and Pills

- **Soon pill:** 11px Figtree 500 muted text in a dashed ink/30 full pill, naming why a feature is off ("Coming soon", "Mainnet only").
- **Transfer kind badge:** 11px muted text in a 1px border full pill ("Transfer", "Swap", "Bridge").
- **Environment badge:** a 32px full pill, 13px semibold. Testnet is outlined (ink/20) with a hollow dot; Mainnet is filled Intaglio Navy with a green dot. It links to the other Environment's dashboard, with a tooltip saying so.

### Cards / Containers

- **Corner Style:** 14px.
- **Background:** Instrument White or Panel Navy on the paper ground.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px Rule Blue-Grey.
- **Internal Padding:** 20px for cards and table edges; 28-36px for cheques.
- **Agent slot:** the Agent name in mono, a trailing arrow, the Balance as a Figure and "Payments received, last 30 days" with a semibold total. Hover lifts 1px and darkens the border to ink/35. The selected slot has an ink border, a 40% accent tint and `aria-current`. An empty slot is a dashed ink/15 outline with "Create Agent" and "N slot free".
- **Notice:** a 14px-radius bar with a title and body. Neutral uses a card fill; warning uses an ochre/45 border and a triangle icon; danger uses a red/40 border, a 6% red wash and `role="alert"`, and names the problem and the fix.

### Inputs / Fields

- **Style:** 32px tall, 10.5px corners, 1px input stroke, transparent fill (input at 30% in dark), 10px side padding, 14px text. Labels sit above in 14px Figtree, help text below in 13px muted.
- **Recipient:** 40px tall, the full address in mono at 13px with 0.06em tracking from `sm`, and 11px with normal tracking below it so all 42 characters fit at 390px.
- **Amount:** a "$" prefix and a MAX chip inside the field.
- **Focus:** the border turns ring-blue with a 3px ring at 50%.
- **Error / Disabled:** errors turn the border red with a 20% red ring and print the fix under the field (name-taken errors offer clickable alternatives). Disabled fields drop to 50% over a muted fill. Selects show the part of the Balance each destination chain can take ("$8.42 available").

### Segmented Control

A muted track with a 1px inset rule and a 2px inner gap. The selected option is an Intaglio Navy thumb that slides between options over 200ms ease-out, with paper-coloured text; others are muted and turn ink on hover. Arrow keys, Home and End move the selection. Used for 7d / 30d / 90d.

### Tables and Lists

Payments sit in a panel with a 12px muted header row, 1px dividers and 14px rows that tint to accent/40 on hover. Columns are Time (relative, with the exact time in a tooltip), Agent (mono), Buyer (MICR), Amount (token logo plus a semibold tabular amount with its symbol) and Transaction. The Transaction cell holds the chain logo, focusable with a "Settled on <chain>" tooltip, and the explorer hash in Link Blue MICR with a small arrow. There is no Chain column. Columns collapse at `md`, `lg` and `sm`, folding the Agent and the transaction under their neighbours on mobile. The Agent column hides when the page already names the Agent.

### Payments Received Chart

A 128px daily bar chart in Intaglio Navy with 2px top corners, 1-2px gaps and 1px border-coloured stubs for empty days, under a dashed top line. A header shows "$1.06 max" and "Per day"; the axis shows the first, middle and last dates. Hover or arrow keys dim other bars to 35% and show a lifted readout ("$0.42 · 9 Payments · Nov 21"), announced to screen readers.

### Navigation

- **Tabs:** Figtree 500 15px, muted by default, ink on hover and when active. The active tab carries a 2px ink underline that scales in from the centre over 300ms on the quint ease-out. 64px tall in the header bar and 48px in the mobile rail, with an inset focus ring.
- **Wordmark:** the Herald logo square in Signal Blue with the Josefin Sans wordmark in ink, 28px tall, linking to Overview.
- **Profile:** a 36px pill with the Signer seal (a 28px ink disc with four fine concentric rings seeded from the Signer address) and, from `xl`, the shortened Signer in MICR. A warning triangle appears when the connected wallet isn't the Signer. Its menu holds the Signer with Copy, a mismatch notice, the System / Light / Dark theme choice and Sign out.

### Tooltips, Menus, Dialogs, Sheets and Toasts

Tooltips invert to Deep Ink Text with paper text at 12px and an 8.4px corner. Menus and popovers are white (or `popover-dark`) with the overlay lift and fade and zoom in from 95% over 100ms from their trigger. Dialogs title in Spectral; the history sheet opens from the right with a Spectral amount title, the static signature and the stamp. Toasts use the popover colours, the 14px radius and a 16px status icon.

### Copy Button and Explorer Link

Copy is a small Link Blue text button with a copy icon that cross-fades and scales to a check for 1.6s, announced as "Copied". Explorer links are MICR hashes in Link Blue with an arrow and an "opens the block explorer" label for screen readers.

### Motion

- **Easing:** `--ease-out-quint` cubic-bezier(0.22, 1, 0.36, 1) for underlines, collapsibles and the ink-draw; `--ease-out-expo` cubic-bezier(0.16, 1, 0.3, 1) for the stamp; plain ease-out for colour and opacity.
- **Durations:** 100ms for overlays, 150ms for row hover, bar dimming and collapsible triggers, 200ms for buttons, cards, the segmented thumb and icon swaps, 250ms for collapsible height, 300ms for page fade and tab underline.
- **Authored moments:** the 900ms ink-draw and the 360ms stamp, in that order.
- **Reduced motion:** every animation and transition collapses to 0.01ms, and the tab rail scrolls without smoothing.

**The One Stroke Rule.** The only drawn animation is the signature, and it plays once, when the wallet signs. Nothing bounces and nothing loops.

## Do's and Don'ts

### Do:

- **Do** show one Balance in USD on every cheque, card and form, and choose a chain only under Withdraw's "To".
- **Do** put the chain logo in a Payment's Transaction cell with a "Settled on <chain>" tooltip, and never add a Chain column.
- **Do** set every figure and heading in Spectral Intaglio Navy, and every address and hash in the MICR mono with 0.14em tracking.
- **Do** keep Signal Blue (`primary`) to action fills and the focus ring, and use Cheque Link Blue (`link`) for text links.
- **Do** reserve the guilloche, the inner frame, the signature and the stamp for instrument panels: the Overview and Agent cheques, the Withdrawal cheque and history sheet, and the sign-in panel.
- **Do** give each cheque exactly one primary action, bottom right.
- **Do** pair every status with a glyph and a word.
- **Do** use the GLOSSARY.md terms exactly (Provider, Agent, Buyer, Signer, Payment, Receiving Address, Balance, Payments received, Withdrawal, Transfer, Approval, Environment, Agent name, API key), in plain sentence case, with buttons that name their action and errors that say what happened and what to do.
- **Do** show unfinished features disabled with a Soon pill that names the reason.

### Don't:

- **Don't** split a Balance by chain or show per-chain amounts outside "What your wallet signs" and Withdrawal history.
- **Don't** use Josefin Sans anywhere outside the wordmark SVG.
- **Don't** put shadows on panels, cards or cheques; shadows belong to popovers, menus, the chart readout, the sheet and the segmented thumb.
- **Don't** build grey stat cards with sparklines, or a sidebar; navigation stays in the header.
- **Don't** add bounce, looping or scattered entrance animations.
- **Don't** write "user", "earnings", "wallet" for a Receiving Address, "sweep" or "payout", and don't use em dashes or exclamation marks in UI copy.
- **Don't** print an amount without its unit.
