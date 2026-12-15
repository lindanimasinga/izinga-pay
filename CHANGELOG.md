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
