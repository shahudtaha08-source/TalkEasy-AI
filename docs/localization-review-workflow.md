# Localization — Native-Speaker Review Workflow

_Date prepared: 2026-12-09 (Asia/Kolkata)_
_Status: **not translated in this task.** No machine translation was added and no
existing string was reviewed by a native speaker._
_Coverage source: `docs/localization-coverage.md` (74 missing keys, identical in
all nine non-English dictionaries)._

Languages: Hindi, Urdu, Marathi, Tamil, Telugu, Malayalam, Kannada, Bengali,
Gujarati. English is the complete base dictionary (566 keys); each non-English
dictionary currently has 492 and falls back to English for the 74 gaps.

## 1. Roles

| Role | Responsibility |
| --- | --- |
| Native reviewer (one per language) | Produces the translation in the target language and reads it aloud for naturalness. |
| Second native reviewer (safety-critical keys only) | Independently checks meaning, tone, and that no safety caveat was softened. |
| Localization lead | Maintains glossary/tone, updates the reviewed gap list/docs, runs tests. |
| Product/safety owner | Signs off emergency/provider and health-caveat wording. |

A reviewer must be a fluent native speaker of that language. Do not use an
unreviewed machine translation pass as the reviewer; machine output may be used
only as a drafting aid that a native reviewer fully edits and approves.

## 2. Non-negotiable rules

1. **Never change a number, URL, brand, or proper noun** (`112`, `14416`,
   `1800-89-14416`, `1800-599-0019`, `+91 9999 666 555`, `9152987821`, “iCall”,
   “Tele MANAS”, “Vandrevala”, “TalkEasy”). Keep digits in Latin form unless the
   language convention and existing file already use native digits.
2. **Never weaken a safety caveat.** “Demo”, “unverified”, “not a diagnosis”,
   “consult a professional”, “not connected” must stay equally clear.
3. **Do not translate English fallback away.** The runtime fallback
   (`dictionary[key] || english[key] || key`) stays unchanged.
4. **Do not add keys that do not exist in `english.ts`.**
5. Keep placeholders/interpolation exactly as in English (`{count}`, `%s`, etc.).
6. Urdu is RTL: check direction, punctuation, and mixed Latin/number runs.

## 3. Priority order (do not start with release notes)

1. **Safety-critical (12):** `emergencyOutsideIndia`, `providerDataNotice`,
   `mlLimitationsTitle`, `deviceNotConnectedBody`, `wearableDemoLabel`,
   `insufficientDataBody`, `showPassword`, `hidePassword`,
   `insufficientDataTitle`, `deviceNotConnectedTitle`, `mlEstimateLabel`,
   `mlExperimentalLabel`.
2. **Navigation-critical (16):** `navDashboard`, `navTrackers`, `navExercise`,
   `navWellness`, `navGrowth`, `navInsightsGroup`, `navSupport`, `navApp`,
   `navWellnessInsights`, `navWearableInsights`, `openMenu`, `closeMenu`,
   `collapseSidebar`, `expandSidebar`, `primaryNavigation`, `navInsights`.
3. **Wellness/wearable caveats (remaining):** `dailyInsights`, `weeklyInsights`,
   `trend30`, `trend90`, `periodDaily`, `periodWeekly`, `period30`, `period90`,
   `sourceLabelWearable`, `sourceLabelManual`, `dataCoverage`, `sampleCount`,
   `missingDataLabel`, `noDataYet`, `couldNotLoad`, `wellnessSourceTitle`,
   `wearableSourceTitle`, `wellnessSourceSubtitle`, `wearableSourceSubtitle`,
   `wellnessInsightsTitle`, `wearableInsightsTitle`, `wearableEmptyHint`,
   `generatedReportRange`, `reportSourceWellness`, `reportSourceWearable`.
4. **Premium / trial:** `premiumRequiredTitle`, `premiumRequiredBody`,
   `trialActiveLabel`, `trialExpiredLabel`, `startFreeTrial`, `freeTrialNotice`,
   `premiumPriceLabel`.
5. **Appearance / release notes:** `appearanceLabel`, `appearanceDesc`,
   `themeSystem`, `themeLight`, `themeDark`, `active`, `effectiveTheme`,
   `whatsNew`, `whatsNewTitle`, `whatsNewDesc`, `viewNotes`, `dismiss`, `done`,
   `appVersionLabel`.

## 4. Workflow (per priority group)

1. Pick one priority group from §3.
2. Translate **the same keys for all nine languages** before removing them from
   the reviewed gap list. The guard test currently pins one shared 74-key set and
   every locale has exactly that set; translating only one language would make
   that locale diverge and fail `tests/localization-critical.test.ts`.
3. Add the keys to each `client/src/i18n/lang/<language>.ts` dictionary.
4. Run the guard test. It will fail until the reviewed gap list is updated:
   - remove the now-translated keys from `KNOWN_MISSING` in
     `tests/localization-critical.test.ts`;
   - update the counts/table and “Missing keys” section in
     `docs/localization-coverage.md`;
   - keep `CRITICAL_KEYS` unchanged (it asserts critical keys are either
     translated or explicitly listed as a known gap).
5. Run `npm.cmd test` and the relevant UI checks.
6. Repeat for the next group. Never leave the repository in a state where some
   locales have a key and others do not, unless the guard has been deliberately
   refactored to a **per-language** expected-gap map (a reviewed test change).

> Alternative for large programmes: first refactor the guard to per-language gap
> maps and add a coverage report, then translate language-by-language. That test
> change must be reviewed; it must not simply weaken the assertion.

## 5. Review checklist (per key)

- [ ] Meaning matches the English source in context (page/component).
- [ ] Safety caveat is not softened or omitted.
- [ ] Tone matches the existing dictionary (formal/informal address).
- [ ] Numbers, helplines, brand names and URLs untouched.
- [ ] No untranslated English left unless it is a proper noun.
- [ ] No empty string; no key typo; key exists in `english.ts`.
- [ ] Placeholders/interpolation preserved.
- [ ] Urdu RTL rendering checked; other scripts render without tofu/missing glyphs.
- [ ] Text fits the UI (buttons/sidebar labels) without truncation on mobile.
- [ ] Second reviewer approved (mandatory for safety-critical and navigation keys).

## 6. Visual QA matrix

Run the app in each locale and capture at least: Landing/login, Dashboard, Find
Help, Sidebar (expanded + collapsed/mobile drawer), Settings appearance, Insights,
Report Library, Release Notes.

```sh
npm.cmd run dev
npm.cmd test
npm.cmd run test:e2e
npm.cmd run build
```

Note: `e2e` does not currently iterate every locale; add screenshots/manual checks
to the release record. English fallback is expected to remain visible until a key
is translated.

## 7. Sign-off matrix

| Language | Reviewer 1 | Reviewer 2 (critical) | Date | Keys covered | Approved |
| --- | --- | --- | --- | --- | --- |
| Hindi | | | | | |
| Urdu | | | | | |
| Marathi | | | | | |
| Tamil | | | | | |
| Telugu | | | | | |
| Malayalam | | | | | |
| Kannada | | | | | |
| Bengali | | | | | |
| Gujarati | | | | | |

Also record which of the 492 **pre-existing** strings were spot-checked. They
were not professionally reviewed before this programme and must not be described
as “reviewed” until this workflow covers them.

## 8. Definition of done

- Zero missing keys for the target group in all nine dictionaries.
- `tests/localization-critical.test.ts` passes with the updated reviewed gap list.
- `docs/localization-coverage.md` counts match the dictionaries.
- Safety-critical wording signed off by the product/safety owner.
- No machine-translation-only strings and no weakened caveats.
