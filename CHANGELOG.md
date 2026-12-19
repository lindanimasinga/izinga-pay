# Changelog

All notable changes to izinga-pay are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [1.2.0] — 2026-12-19

**Release type:** Security Patch Release — Pentest Remediation (SEC-PII-01, PAY-tip-public-recipient-lookup).

**Release gates:**
- Code Review PASS on all security branches before merge to develop.
- Full unit suite green on develop (538574a).
- QA full regression pass on release/1.2.0: PENDING (Gate 2 not yet complete).
- Release approved by Lindani Masinga: PENDING.

**Finish-blockers before release/*→main:**
1. Manual mode required (auto-mode classifier blocks `git flow release finish`).
2. ijudi-api 1.26.0 must be live before this frontend deploys (depends on `/public/tip-recipient`
   and the authenticated `/user` gate).
3. QA full regression PASS on this release branch.

**Deployment sequence:** Deploy ijudi-api 1.26.0 first. This app depends on both the
`/public/tip-recipient` endpoint (tip flow) and the authenticated `/user` gate (JWT interceptor).

**Rollback:** `firebase hosting:rollback` to 1.1.0. This restores the unauthenticated tip flow
and the unprotected user lookup — only safe if ijudi-api is simultaneously rolled back to 1.25.0.
Never roll back this app without also rolling back the backend.

### Changes

**SEC-PII-01 — Firebase JWT interceptor**
- [SECURITY] `FirebaseAuthInterceptor` added — attaches a Firebase Bearer JWT to every outbound
  request to `environment.izingaUrl`. Callers receive HTTP 401 from the backend if the token is
  absent or invalid.

**PAY-tip-public-recipient-lookup — Wire tip flow to public endpoint**
- [FIX] Anonymous tip flow (`pay.izinga.co.za/tip`) now calls
  `GET /public/tip-recipient?mobileNumber={number}` instead of the now-authenticated
  `GET /user/{mobileNumber}`. This restores the ability for unauthenticated payers to look up
  a recipient by phone number on the tip screen.

---

## [1.1.0] — 2026-12-15

**Release type:** Minor Feature Release. TIP-SLIDER-01 (tip amount slider) and PAY-RESKIN-01 (app-wide restyle).

**Release gates:**
- **Code Review PASS:**
  - TIP-SLIDER-01: 23ae7c2, after FIX-01 (type=text comma input);
  - PAY-RESKIN-01: cde8116, after FIX-01/02 (scrim close).
- **QA PASS, hands-on at 375 px in light and dark, against the local UAT API (ijudi-api 1.25.0)**, with real Yoco test-mode checkouts:

  | Order | Tip | Total | Notes |
  |---|---|---|---|
  | GZQY8 | R10.00 | R10.65 | |
  | GRX1P | R52.50 | R55.91 | entered as "52,5" |
  | E50VO | R10.00 | R10.65 | on the restyled screens |

  The Yoco amount matched the on-screen total each time.
- **Unit tests and builds:** full suite 249/249; dev and prod builds clean.
- **Lindani's decisions on 2026-12-15:**
  - processing fee shown in rand only (no %);
  - explainer copy "This covers payment processing so that {name} gets the full tip." (no withdrawal mention);
  - gold CTA; dark header kept;
  - the same button styles and font across the app.
- **Release approved** by Lindani Masinga on 2026-12-15 ("when all test are done. release").

**Deployment:** Firebase Hosting, target prod, via the GitHub Actions deploy on push to master. CI reruns the test suite before deploying. Frontend only; no backend change.

**Rollback:** `firebase hosting:rollback` to 1.0.1, or revert the master merge commit. No data or contract changes, so rollback is safe at any time.

**Known follow-ups (not gating):**
- The slider's visual track is 6px; the 44px wrapper handles touch, but the hit area could be enlarged.
- White on gold `#a17131` measures 4.27:1 (pre-existing).
- `.tip-intro-block` overflows at 200% zoom (pre-existing).
- The promo-code input still uses Bootstrap `form-control`.
- The DELAYED state was verified from the template only.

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
