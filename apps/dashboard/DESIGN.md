---
name: Herald Dashboard
description: A clean bank statement for money the Provider's own wallet controls.
colors:
  paper: "#f4f7fb"
  card: "#ffffff"
  foreground: "#0e1e3d"
  ink: "#0a2a66"
  link: "#0058d6"
  primary: "#006aff"
  primary-foreground: "#ffffff"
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
  figure-sm:
    fontFamily: "Spectral, ui-serif, Georgia, serif"
    fontSize: "1.75rem"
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
  agent-name-suffix:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "1.125rem"
    fontWeight: 400
    letterSpacing: "0em"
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
rounded:
  sm: "1px"
  md: "2px"
  full: "9999px"
spacing:
  hairline: "1px"
  card: "20px"
  page-x-mobile: "20px"
  panel: "24px"
  summary: "28px"
  page-x: "32px"
  form-panel: "32px"
  page-top: "40px"
  section: "48px"
  page-bottom: "96px"
  container: "1200px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "32px"
  button-primary-cta:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.nav}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-outline-hover:
    backgroundColor: "{colors.muted}"
  input:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
    height: "32px"
  input-form:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "40px"
  input-recipient:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.micr}"
    rounded: "{rounded.md}"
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
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  environment-badge-mainnet:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  profile-trigger:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "36px"
  panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
  balance-panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "{spacing.panel}"
  agent-slot:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "{spacing.card}"
  agent-slot-active:
    backgroundColor: "{colors.accent}"
  segmented:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.md}"
    padding: "2px"
    height: "32px"
  segmented-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
  step-marker:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    size: "32px"
  step-marker-done:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  soon-tag:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  tooltip:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  code-block:
    backgroundColor: "{colors.paper-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
---

# Design System: Herald Dashboard

## Overview

**Creative North Star: "The Cheque"**

The dashboard reads like a clean bank statement for money the Provider's own wallet controls. Its one defining move is the amount line of a cheque: each Balance is set as one large tabular Spectral figure in intaglio navy on a flat white panel, over a single hairline rule. Nothing else decorates the page. The system rejects the dark developer console with grey stat cards and sparklines.

Everything is flat paper. Light mode is cool paper with white panels; dark mode is deep night navy with slightly lifted navy panels. Panels are drawn with 1px rules and 2px corners, and depth comes from tone and lines. Density is low and readable from across a room: one figure per panel, one primary action per panel, generous section gaps, and as few words as the task allows.

Three faces carry three jobs. Spectral sets headings and figures. Figtree sets all UI text. JetBrains Mono, tracked wide like a MICR line, sets addresses and hashes. Josefin Sans appears only as outlined glyphs inside the wordmark SVG.

**Key Characteristics:**

- One Balance in USD per panel, with no chain split anywhere a Balance is shown.
- Intaglio navy for figures and headings; logo blue only for actions; a darker link blue for text links.
- Flat panels with no background graphics or ornament.
- Sharp corners: 2px at most, with only coin logos and status dots round.
- Shadows only on things that float: menus, selects, the history sheet and the chart readout.
- Short ease-out fades and colour changes. No bounce, no loops, no drawn animation.
- All navigation in the header; no sidebar.
- Say less: every label and hint earns its place.

**The One Balance Rule.** A Balance is always one figure in USD. Chains appear only where money leaves (the Withdrawal's "To" chain and the "You receive" row), in the collapsed "What your wallet signs" detail, in a Withdrawal's Transfers, and as a small chain logo in a Payment's Transaction cell.

## Colors

A two-blue palette on cool paper: intaglio navy for what you read, logo blue for what you press.

### Primary

- **Herald Signal Blue** (`primary`, light; `primary-dark`, dark): the logo's blue. Used only for primary action fills (Withdraw, Review Withdrawal, Create Agent, Create API key, Sign in with Ethereum), the focus ring, the caret, and the text-selection tint at 22%. Hover drops it to 80%.
- **Link Blue** (`link`, light; `link-dark`, dark): text links, Copy buttons, explorer links, "Create Agent" in an empty slot and "View all Payments". It is darker than Signal Blue in light mode so 13-15px text passes AA on paper.

### Secondary

- **Intaglio Navy** (`ink`, light; `ink-dark`, dark): every figure, heading, Agent name, MICR address, the tab underline, the segmented thumb, the chart bars, the MAX chip when on, completed sign-in step markers and the Mainnet badge fill. In dark mode it inverts to a pale blue-white so the figures stay the brightest thing on the page.

### Neutral

- **Cool Paper** (`paper`, light) / **Night Navy** (`paper-dark`): the page ground, the sticky header and the mobile action bar at 95%. Night Navy is also the code-block surface in both themes.
- **Instrument White** (`card`) / **Panel Navy** (`card-dark`): panels, cards, form fields on the Withdraw form. Popovers and the history sheet are white in light and `popover-dark` in dark.
- **Deep Ink Text** (`foreground`, light; `foreground-dark`, dark): running UI text that is not a figure or heading. Tooltips invert it into their background.
- **Slate Note** (`muted-foreground`, light; `muted-foreground-dark`, dark): labels, helper text, table headers, inactive tabs, timestamps and the `.xhrld.eth` suffix in an Agent page title.
- **Rule Blue-Grey** (`border`, light; `border-dark`, dark): every 1px panel border, table divider and header rule. `input` and `input-dark` are the slightly stronger field strokes.
- **Washes** (`secondary`, `muted`, `accent` and their dark twins): segmented track, monogram fills, the MAX chip at rest, row hover (accent at 40-60%), menu hover, the selected Agent slot tint.

### Status

- **Settled Green** (`success`, `success-dark`), **Caution Ochre** (`warning`, `warning-dark`) and **Void Red** (`destructive`, `destructive-dark`): status text, the Mainnet dot, warning and danger notices, the mainnet banner. In dark mode the foreground on a success or warning fill switches to `success-foreground-dark` and `warning-foreground-dark`.

**The Blue Has One Job Rule.** Signal Blue fills actions and nothing else. Headings, figures, chart bars and selected states are Intaglio Navy; text links are Link Blue.

**The Never By Colour Alone Rule.** Every status pairs its colour with a glyph and a word: a check for Completed and Delivered, a cross for Failed, a ringed dot for Processing and Submitted, a struck circle for Expired, a dashed circle for Awaiting approval and Pending.

## Typography

**Display Font:** Spectral 400, 500 and 400 italic (with ui-serif, Georgia)
**Body Font:** Figtree Variable (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono Variable (with ui-monospace)
**Wordmark only:** Josefin Sans, outlined inside the wordmark SVG

**Character:** Spectral gives the figures the engraved seriousness of a printed amount line. Figtree keeps the controls friendly and plain. The wide-tracked mono reads as the machine line along the bottom of a cheque.

### Hierarchy

- **Display** (Spectral 400, clamp(3.25rem, 7vw, 5.5rem), line-height 1, -0.02em, lining tabular figures): the one Balance on the Overview and Agent pages.
- **Figure Large** (Spectral 400, clamp(2.5rem, 5vw, 3.25rem), line-height 1, -0.01em): "You send" on the Withdrawal summary.
- **Figure Medium** (Spectral 400, 2.5rem, line-height 1): the Payments received total.
- **Figure** (Spectral 400, 2rem, line-height 1): Agent slot and Agent row Balances.
- **Figure Small** (Spectral 400, 1.75rem, line-height 1): the Withdraw "From" Balance. The mobile action bar sets "You send" at 1.375rem.
- **Headline** (Spectral 500, 2rem, line-height 1.25, -0.02em): page titles. On an Agent page the title is the Agent's label in Headline followed by the **Agent-name suffix** (JetBrains Mono 400, 1.125rem, no extra tracking, Slate Note): `weather` + `.xhrld.eth`.
- **Headline Small** (Spectral 500, 1.75rem): empty-state headings ("No Agent here") and the sign-in API key step.
- **Title** (Spectral 500, 1.25rem, -0.01em): section headings and the headings inside panels ("Balance", "Payments received"), with an optional Figtree 14px muted count beside them ("Agents 2 of 3"). Withdraw's "From" and "To" use Title at 400 followed by a 1px ink/15 rule to the edge.
- **Dialog title** (Spectral 400, 1.375rem); the history sheet's amount title is Spectral 400 at 1.5rem.
- **Body Lead** (Figtree 400, 15px, line-height 1.625, max ~42rem): page descriptions, one sentence where possible.
- **Body** (Figtree 400, 14px): table cells, controls, list text. Tables use tabular numerals.
- **Helper** (Figtree 400, 13px, muted): field help, notes under an action, errors in context.
- **Label** (Figtree 400, 12px, muted, sentence case): field labels ("Address", "You send"), table headers, chart axes. 11px is reserved for Soon tags, the MAX chip and the mobile action bar label.
- **Nav** (Figtree 500, 15px): header tabs and the primary CTA label. Sign-in step titles are Figtree 600 at 15px.
- **MICR** (JetBrains Mono, 0.14em tracking, ligatures off): Addresses, the Owner wallet address, Buyer addresses and hashes, at 15px in the Balance panel, 13px in rows and tables, 12px for explorer links. Field values and Buyer cells narrow the tracking to 0.06em. Shortened values show the full value in a mono tooltip.
- **Agent name** (JetBrains Mono 500, 14px on Overview slots and 15px on Agents rows, no extra tracking): `weather.xhrld.eth` wherever an Agent is named in full.

**The Three Faces Rule.** Spectral for headings and figures, Figtree for everything you operate, mono for anything a machine wrote. A total that sits inside running text uses Figtree semibold tabular figures, not Spectral.

**The Amount Carries Its Unit Rule.** Every amount is printed with its unit in the same cell: "$14.20", "0.05 USDC", "≈ 0.00172 ETH".

## Layout

Pages sit in a centered 1200px container with 20px side padding on mobile and 32px from `sm`, 40px top and 96px bottom padding, and 48px between sections. Each page fades in over 300ms.

The header is the only navigation. It is a sticky 64px bar on paper at 95% with a backdrop blur and a 1px bottom rule. The wordmark sits left, the page tabs (Overview, Agents, Payments, Withdraw, API keys) are centered from `lg` (1024px), and the Environment badge and the profile trigger sit right. Below `lg` the tabs drop to a second 48px rail that scrolls horizontally, fades its edges with a mask when it overflows, and scrolls the active tab into view. On mainnet a one-line ochre banner sits under the header.

The Overview opens with the Balance panel taking two-thirds of the width (`2fr / 1fr` from `lg`) and Payments received in the remaining third. Below it sit the Agents as three equal slots (from `md`) and then Latest Payments beside Latest Withdrawals (`2fr / 1fr` from `xl`). The Agent page repeats the Balance and Payments received pair, then Latest Payments beside Accept Payments. The Agents page lists one full-width row per Agent. Withdraw is a form panel ("From", then "To") over 7 of 12 columns beside a sticky Withdrawal summary over 5; below `lg` the summary follows the form and a sticky bottom action bar (68px plus the safe-area inset) carries "You send" and a full-width "Review Withdrawal".

Sections put their heading outside the panel, on one baseline with the section's action link on the right. Card padding is 20px, the Balance and Payments received panels use 24px, the Withdrawal summary 28px from `sm`, and the Withdraw form 32px from `sm`.

## Elevation & Depth

The system is flat. Depth comes from tonal layering (paper under white or navy panels) and 1px rules. Shadows appear only on things that float above the page.

### Shadow Vocabulary

- **Overlay lift** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)` plus a 1px ring of foreground at 10%): dropdown menus, select lists and popovers.
- **Sheet lift** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): the Withdrawal history sheet.
- **Chart readout lift** (`box-shadow: 0 6px 20px -8px rgb(10 42 102 / 0.35)`): the per-day readout above the Payments received bars.

**The Flat Paper Rule.** Panels, cards and rows never carry a shadow or a background graphic. A panel separates from the page by tone and a 1px border; a selected card separates by an ink border and an accent tint.

## Shapes

Corners are sharp. Every panel, card, button, input, select, notice, dialog, menu, tooltip and code block uses a 2px corner (`--radius: 0.125rem`, which every Tailwind radius step except `sm` resolves to). Small marks use 1px: the Environment badge, the profile trigger, Soon tags, the MAX chip, the segmented thumb, sign-in step markers, chain logos and monograms. Only token logos and status dots are round. Chart bars have 2px top corners.

Lines do the structural work: 1px panel borders, 1px table dividers, a 1px ink/15 rule under the Balance figure and after Withdraw's group titles, a 2px ink tab underline, a dashed 1px top line on the chart, a 1px connector between sign-in steps, and dashed borders for empty Agent slots and Soon tags.

**The Two Pixel Rule.** No corner exceeds 2px. Round is reserved for coins and status dots.

## Components

### Buttons

Plain and confident: one filled blue button per panel, everything else outlined or textual.

- **Shape:** 2px corners.
- **Primary:** Signal Blue fill with white Figtree 500 text, 32px by default. Page CTAs (Withdraw, Review Withdrawal, Create Agent, Sign in with Ethereum) are 44px tall with 20px side padding and 15px text; Withdraw goes full width below `sm`.
- **Hover / Focus / Active:** hover fades the fill to 80%. Focus draws a 3px ring at 50% plus a ring-coloured border. Press nudges down 1px, and the Balance panel's Withdraw scales to 0.98.
- **Busy:** a building or signing button stays at full opacity with a spinner and a label that names the step ("Building…", "Getting a Uniswap quote…"). Only truly disabled buttons drop to 50%, with the reason in helper text under them.
- **Outline:** paper fill, 1px border, hover to the muted wash. Page actions such as View Payments and Back to Agents are 40px with 16px padding. Used for Cancel, Try again and secondary navigation. Ghost and link variants exist for icon buttons and inline actions.
- **Destructive:** red text on a 10% red wash, used for Revoke.

### Balance Panel (defining component)

The flat panel that carries a Balance, on the Overview and every Agent page.

- A white (or Panel Navy) panel, 1px border, 2px corners, 24px padding, nothing drawn on its face.
- Top line: the "Balance" Title on the left; on the Overview an Agent picker ("All Agents" or one Agent) on the right.
- The figure in Display over a full-width 1px ink/15 rule. If part of the Balance couldn't be read, one 13px muted line says it may be higher.
- Footer: the Address bottom left, labelled "Address", as a MICR line with a Copy button (full from `xl` on the Agent page, shortened elsewhere; absent when the Overview shows all Agents), and the Withdraw CTA bottom right. Under $1 the CTA is disabled with "Nothing to withdraw yet."

### Withdrawal Summary

The right-hand panel on Withdraw: "You send" in Figure Large, then a ruled list of "You receive" (token logo, amount, "on" and the chain), "Recipient" (MICR), and once built "Receive at least", "Route: Powered by Uniswap Labs" and "Approve before". Approval adds a Completed-style "Approved" Status Mark beside "You send". A collapsible "What your wallet signs · N Transfers" lists each Transfer and the full recipient.

### Status Mark

Inline status in lists, tables, the summary and the history sheet: a 12px SVG glyph plus the word, Figtree 500 at 13-14px, in the tone colour (ink, link, success, destructive or muted). "Processing (1/2)" and "Completed (1/2)" carry Transfer counts.

### Chips and Tags

- **Soon tag:** 11px Figtree 500 muted text in a dashed ink/30 outline with 1px corners, naming the reason once ("Coming soon", "Mainnet only").
- **Environment badge:** 32px tall, 1px corners, 13px semibold. Testnet is outlined (ink/20) with a hollow dot; Mainnet is filled Intaglio Navy with a green dot. It links to the other Environment's dashboard, with a tooltip saying so.
- **MAX chip:** 24px, 1px corners, 11px semibold uppercase, inside the Amount field. Secondary wash at rest, ink fill when on.

### Cards / Containers

- **Corner Style:** 2px.
- **Background:** Instrument White or Panel Navy on the paper ground.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px Rule Blue-Grey.
- **Internal Padding:** 20px for cards, rows and table edges; 24px for the Balance and Payments received panels.
- **Agent slot (Overview):** the Agent name in mono, a trailing arrow, the Balance as a Figure and "$2.37 from 77 Payments, last 30 days". Hover lifts 1px and darkens the border to ink/35. The selected slot has an ink border, a 40% accent tint and `aria-current`. An empty slot is a dashed ink/25 outline with a Link Blue "Create Agent".
- **Agent row (Agents page):** one full-width panel per Agent with the Agent name and a Copy button, the Address with Copy, the 30-day received line, the Balance as a Figure and an arrow. The whole row links to the Agent page.
- **Notice:** a 2px-corner bar with a title and body. Neutral uses a card fill; warning uses an ochre/45 border and a triangle icon; danger uses a red/40 border, a 6% red wash and `role="alert"`, and names the problem and the fix.

### Inputs / Fields

- **Style:** 32px tall, 2px corners, 1px input stroke, transparent fill (input at 30% in dark), 10px side padding, 14px text. Withdraw and dialog fields are 40-44px on a card fill. Labels sit above in 14px Figtree, help text below in 13px muted.
- **Recipient:** 40px tall, the full address in mono at 13px with 0.06em tracking from `sm`, and 11px with normal tracking below it so all 42 characters fit at 390px.
- **Amount:** a "$" prefix and the MAX chip inside the field, value in 15px semibold tabular ink.
- **Agent name field:** mono 15px with the `.xhrld.eth` suffix fixed inside the field.
- **Focus:** the border turns ring-blue with a 3px ring at 50%.
- **Error / Disabled:** errors turn the border red with a 20% red ring and print the fix under the field (name-taken errors offer clickable alternatives). Disabled fields drop to 50% over a muted fill.

### Segmented Control

A muted track with a 1px inset rule and a 2px inner gap. The selected option is a 1px-corner Intaglio Navy thumb that slides between options over 200ms ease-out, with paper-coloured text; others are muted and turn ink on hover. Arrow keys, Home and End move the selection. Used for 7d / 30d.

### Date Range Picker

An outline button on a card fill, 32px tall beside the Agent picker, with a calendar icon and the range ("Nov 7 – Dec 6, 2026"). It opens a popover with two months (one below `sm`) of whole days in the browser's time zone. The first and last days are Intaglio Navy with paper-coloured text, the days between are muted, and future days are disabled. A range is at most 30 days: the first click starts one and the second ends it, and a second click more than 30 days away starts over. A footer says "Up to 30 days." and offers "Last 7 days" and "Last 30 days". The default, the last 30 days, keeps the URL clean. A URL with only `from` shows 30 days from it, up to today, and one with only `to` shows the 30 days ending on it.

### Tables and Lists

Payments sit in a panel with a 12px muted header row, 1px dividers and 14px rows that tint to accent/40 on hover. Columns are Time (relative, with the exact time in a tooltip), Agent (mono), Buyer (MICR), Amount (token logo plus a semibold tabular amount with its symbol) and Transaction. The Transaction cell holds the chain logo, focusable with a "Settled on <chain>" tooltip, and the explorer hash in Link Blue MICR with a small arrow. There is no Chain column. Columns collapse at `md`, `lg` and `sm`, folding the Agent under the time on mobile. The Agent column hides when the page already names the Agent. Withdrawal lists use the same rows with a Status Mark on the right; a just-approved row tints to primary/8 and fades back over 700ms.

### Payments Received Chart

An 80px daily bar chart in Intaglio Navy with 2px top corners, 1-2px gaps and 1px border-coloured stubs for empty days, under a dashed top line. A header shows "$0.99 max" and "Per day"; the axis shows the first, middle and last dates. Hover or arrow keys dim other bars to 35% and show a lifted readout ("$0.42 · 9 Payments · Nov 21"), announced to screen readers.

### Navigation

- **Tabs:** Figtree 500 15px, muted by default, ink on hover and when active. The active tab carries a 2px ink underline that scales in from the centre over 300ms on the quint ease-out. 64px tall in the header bar and 48px in the mobile rail, with an inset focus ring.
- **Wordmark:** the Herald logo square in Signal Blue with the Josefin Sans wordmark in ink, 28px tall, linking to Overview.
- **Profile:** a 36px card-filled trigger with 1px corners showing a wallet icon, or from `xl` the shortened Owner wallet address in MICR. A warning triangle appears when the connected wallet isn't the Owner wallet. Its menu holds "Owner wallet" with the address and Copy, a mismatch notice, the System / Light / Dark theme choice and Sign out.

### Sign-in Steps

A single panel of numbered steps (Connect your wallet, Prove you're a person, Sign one message). Each marker is a 32px square with 1px corners: outlined ink/30 with the number while pending, filled ink with a check when done, joined by a 1px connector. The step's action sits under its text.

### Code Block

Quick start snippets on Night Navy with pale ink text in both themes, 2px corners, a 12px muted title bar with a Copy icon, and 12.5px mono with relaxed leading.

### Tooltips, Menus, Dialogs, Sheets and Toasts

Tooltips invert to Deep Ink Text with paper text at 12px and a 2px corner. Menus, selects and popovers are white (or `popover-dark`) with the overlay lift and fade and zoom in from 95% over 100ms from their trigger. Dialogs title in Spectral. The Withdrawal history sheet opens from the right with a Spectral amount title, the Agent name in mono, a Status Mark, a ruled detail list and one card per Transfer. Toasts use the popover colours and a 16px status icon.

### Copy Button and Explorer Link

Copy is a small Link Blue text button with a copy icon that cross-fades and scales to a check for 1.6s, announced as "Copied". Explorer links are MICR hashes in Link Blue with an arrow and an "opens the block explorer" label for screen readers.

### Motion

- **Easing:** `--ease-out-quint` cubic-bezier(0.22, 1, 0.36, 1) for the tab underline and collapsible height; plain ease-out for colour, opacity and small transforms.
- **Durations:** 100ms for overlays, 150ms for row hover, bar dimming and collapsible triggers, 200ms for buttons, cards, the segmented thumb and icon swaps, 250ms for collapsible height, 300ms for page fade, tab underline and sign-in step markers, 700ms for a fresh Withdrawal row's tint to fade.
- **Reduced motion:** every animation and transition collapses to 0.01ms, and the tab rail scrolls without smoothing.

**The Quiet Motion Rule.** Motion only confirms state: fades, colour changes and a 1px nudge. Nothing is drawn, nothing bounces and nothing loops.

## Do's and Don'ts

### Do:

- **Do** show one Balance in USD on every panel, card and form, and choose a chain only under Withdraw's "To".
- **Do** put the chain logo in a Payment's Transaction cell with a "Settled on <chain>" tooltip, and never add a Chain column.
- **Do** set every figure and heading in Spectral Intaglio Navy, and every address and hash in the MICR mono with 0.14em tracking.
- **Do** keep Signal Blue (`primary`) to action fills and the focus ring, and use Link Blue (`link`) for text links.
- **Do** keep every corner at 2px, or 1px on small marks, and keep round shapes to token logos and status dots.
- **Do** give each panel exactly one primary action, bottom right.
- **Do** pair every status with a glyph and a word.
- **Do** label the Signer "Owner" (or "Owner wallet") and the Receiving Address "Address" on screen, and use the other GLOSSARY.md terms exactly (Provider, Agent, Buyer, Payment, Balance, Payments received, Withdrawal, Transfer, Approval, Environment, Agent name, API key) in plain sentence case.
- **Do** say less: cut any label, hint or line that repeats a heading or explains the obvious, name buttons by their action, and write errors as what happened and what to do.
- **Do** show unfinished features disabled with one Soon tag that names the reason.

### Don't:

- **Don't** split a Balance by chain or show per-chain amounts outside "What your wallet signs" and a Withdrawal's Transfers.
- **Don't** add background patterns, ornaments or drawn marks to panels; the figure and its rule are the only decoration.
- **Don't** round a corner past 2px.
- **Don't** use Josefin Sans anywhere outside the wordmark SVG.
- **Don't** put shadows on panels, cards or rows; shadows belong to menus, selects, popovers, the history sheet and the chart readout.
- **Don't** build grey stat cards with sparklines, or a sidebar; navigation stays in the header.
- **Don't** add bounce, looping or scattered entrance animations.
- **Don't** write "user", "earnings", "wallet" for an Agent's Address, "sweep" or "payout", and don't use em dashes or exclamation marks in UI copy.
- **Don't** print an amount without its unit.
