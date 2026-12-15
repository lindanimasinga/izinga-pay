# Changelog

All notable changes to izinga-pay are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Added — TIP-SLIDER-01

#### Amount selection UI
- Gold amount-readout pill above the tip form showing the live tip total (R).
  `aria-live="polite"` announces changes to screen readers.
- Four preset chip buttons (R20, R50, R100, R200) with `aria-pressed` state.
  Default selection is R50, set when a messenger resolves.
- Custom slider (R10–R500, step R5) with:
  - Native `<input type="range">` handling keyboard navigation (opacity 0,
    pointer-events none) so arrow keys move in R5 steps without snap.
  - Custom visual track/thumb for mouse and touch interaction.
  - Snap-to-round on drag release (touchend/mouseup) only — snap targets:
    R20, R50, R100, R150, R200, R250, R300, R500 (window ±7 units).
- Custom typed amount input (R10–R3000) with inline validation message.
  Syncs the slider position for amounts ≤ R500.

#### Processing fee display
- Fee row shows processing fee in rand only. No "%" anywhere in the UI.
- Total charged to card row beneath the fee.
- "?" button opens the fee explanation bottom sheet.

#### Fee explanation bottom sheet (OWQ-01 RESOLVED)
- Approved copy: "This covers payment processing so that {firstName} gets the
  full tip." Name uses the first word of the messenger's name in title case;
  falls back to "they" when the name is blank or absent.
  No "withdrawal" appears anywhere in the UI.
- Bottom sheet: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` on
  the title element.
- Focus moves to the × close button on open; returns to the "?" button on
  close (×, scrim tap, or Escape).
- Slide-up animation suppressed under `prefers-reduced-motion: reduce`.

#### Payment flow
- Pay button label: "Pay R{total} via Yoco" — updates live.
- Processing overlay (spinner + "Processing payment…") covers the card while
  `startYocoPayment()` is in flight; `isProcessing` guard prevents double-tap.
- "Secured by Yoco" line beneath the pay button.

#### Tests added
- `snapToRound()` — 8 cases covering all snap values and no-snap gaps.
- `getMessengerFirstName()` — null, blank, whitespace, full name, all-caps.
- `feeExplainerBody` — name present, name absent, no "withdrawal" in body or
  template constant.
- Preset chip logic — `isPresetActive`, `onPresetSelect`, default on load.
- Custom amount — valid, invalid, out-of-range, cleared, `isAboveSliderMax`.
- Fee calculations — `processingFee`, `totalAmount`, `payButtonLabel`.
- `isPayDisabled` — all three failure modes.
- Bottom sheet — `openFeeExplainer`, `closeFeeExplainer`, scrim click, Escape.
- `isProcessing` guard — double-tap prevention.
- OWQ-01 regression — "withdrawal" absent from rendered DOM in both states.

### Changed — PAY-RESKIN-01

#### Global design language applied across all screens

- **Font**: replaced Roboto (Google Fonts) + self-hosted Catamaran `@font-face`
  declarations with a single Google Fonts import covering Catamaran
  wght@400;600;700;800. All four weights now load correctly; previously
  only ~500 and 600 were available locally, so the browser synthesised
  missing weights.
- **Global `.iz-*` class system** promoted to `src/styles.css`:
  - `.iz-label` — 11 px / 700 / uppercase / 0.07 em tracking / opacity 0.75;
    replaces `h4.card-title` section headings across all screens.
  - `.iz-btn-primary` — min-height 54 px / 17 px / 700 / border-radius 10 px /
    gold `var(--btn-bg-color)` background; replaces all Bootstrap
    `btn btn-lg btn-block btn-primary bg-dark` patterns.
  - `.iz-btn-primary--danger` — red `#cc2222` variant for destructive CTAs
    (Screen G "Try again").
  - `.iz-btn-secondary` — min-height 44 px / 15 px / 600 / `1.5px solid
    var(--text-color)` outline; replaces `.btn-outline-secondary` patterns.
  - `.iz-info-btn` / `.iz-info-glyph` — fee explainer trigger button.
  - `.iz-sheet-scrim`, `.iz-sheet`, `.iz-sheet-drag`, `.iz-sheet-header`,
    `.iz-sheet-title`, `.iz-sheet-close`, `.iz-sheet-body` — bottom-sheet
    pattern shared between tip and future screens.
  - `@keyframes iz-slide-up` — shared entrance animation.
  - `.iz-secure-line` — "Secured by Yoco" line beneath CTA buttons.
  - `:focus-visible` — 2 px gold outline on all focusable elements.
- **`src/app/tip/tip/tip.component.html`**: migrated all component-local button,
  secure-line, info-button, and bottom-sheet class names to global `.iz-*`
  equivalents; label elements migrated to `.iz-label`.
- **`src/app/tip/tip/tip.component.css`**: removed `.tip-pay-btn`,
  `.tip-secure-line`, `.tip-fee-info-btn`, `.tip-fee-info-glyph`,
  `.tip-fee-scrim`, `.tip-fee-sheet`, `@keyframes tip-slide-up`, and all sheet
  sub-classes — all promoted to `styles.css`.
- **`src/app/pay/pay.component.html`**: `h4.card-title` section headings
  ("Payment Details", "Order Summary") migrated to `p.iz-label`.
- **`src/app/yoco/yoco.component.html`**: "Apply Promo Code", "Pay Now", and
  "Card On Delivery" buttons migrated from `btn btn-lg btn-block btn-primary
  bg-dark shadow-sm` to `.iz-btn-primary`.
- **`src/app/tip/sucess/sucess.component.html`**: reference label migrated to
  `p.iz-label`; "Continue" button to `.iz-btn-primary`; "Close this window"
  and "Get help" to `.iz-btn-secondary`; "Try again" to
  `.iz-btn-primary.iz-btn-primary--danger`.
- **`src/app/tip/sucess/sucess.component.css`**: removed Bootstrap
  `.btn-outline-secondary` overrides (now dead); removed `min-height` from
  `.state-action-btn` so `.iz-btn-primary`'s 54 px wins; added
  `font-family: inherit` to `.state-panel`.
