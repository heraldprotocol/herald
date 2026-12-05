---
version: 1
slug: "src-routes-root-tsx"
primary_target: "src/routes/__root.tsx"
related_targets: ["src/routes"]
---

Scope: the whole Herald dashboard (Sign in, Overview, Agents, Agent detail, Payments, Withdraw, API keys). Mode: operate. Code-led, no image generation.

Audience and job: Providers checking that Payments arrived and withdrawing an Agent's Balance; demo judges reading it on a projector. Constraints: header-only navigation, primary #006AFF, Josefin Sans for the wordmark only, light and dark, WCAG 2.2 AA, glossary terms only.

## Direction contract

THESIS: The dashboard is a chequebook for money the Provider's own Signer controls. Balances are printed like the face of a cheque and the Approval is the signature on it. It refuses the dark developer console with grey stat cards and sparklines.

OWN-WORLD: Cool paper #F4F7FB with white instrument panels in light mode; deep night navy #0B1020 with #121A30 panels in dark mode. Intaglio navy #0A2A66 for figures and headings, #006AFF only for actions and links, guilloche hairlines #C8D6EE drawn as SVG. Spectral for figures and headings, Figtree for UI text, JetBrains Mono tracked wide like a MICR line for addresses and hashes. 1px rules and 14px panel radius. No shadows other than one soft lift on popovers.

STORY: The Provider sees one Balance without thinking about chains, trusts that one signature moves it, and presses Withdraw. Elsewhere they create Agents, copy API keys and read Payments.

FIRST VIEWPORT: Header with the logo and wordmark on the left, tabs in the center and the Environment badge plus Signer on the right. Under it the cheque panel takes two-thirds of the width: the one Balance in large Spectral with no chain split, the Receiving Address as a MICR line, a Signer signature line, and the Withdraw primary button bottom right. Payments received with a 7d/30d/90d segmented control and a daily bar chart sits in the remaining third. Below are the Agent roster with 3 slots and Latest Payments.

FORM: The Cheque, my own grounded candidate ranked 1, shown as the pick card. seed:58e1d4dc2302c22d. Signature interaction: the Approval is drawn as a signature line on the Withdrawal cheque, and signing ink-draws the line before the status stamps in. Motion grammar: short ease-out fades and a single stroke-draw on the signature line, with no bounces and no looping animation.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
