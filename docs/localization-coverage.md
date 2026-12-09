# Localization Coverage Audit

_Generated: 2026-12-08 (Asia/Kolkata)_
_Method: imported every dictionary in `client/src/i18n/` with `tsx` and compared its keys against `client/src/i18n/english.ts`._

## Headline numbers

| Language | Populated keys | Missing keys | Empty-string values | Extra keys (not in English) |
| --- | ---: | ---: | ---: | ---: |
| English (base) | 566 | 0 | 0 | 0 |
| Hindi | 492 | 74 | 0 | 0 |
| Urdu | 492 | 74 | 0 | 0 |
| Marathi | 492 | 74 | 0 | 0 |
| Tamil | 492 | 74 | 0 | 0 |
| Telugu | 492 | 74 | 0 | 0 |
| Malayalam | 492 | 74 | 0 | 0 |
| Kannada | 492 | 74 | 0 | 0 |
| Bengali | 492 | 74 | 0 | 0 |
| Gujarati | 492 | 74 | 0 | 0 |

All nine non-English dictionaries are missing **exactly the same 74 keys**. There are no empty
strings and no orphan keys. No machine-generated translations were added during this repair.

## Fallback behaviour (verified)

`client/src/i18n/LanguageContext.tsx` resolves a string as:

```ts
dictionary[key] || baseTranslations[key] || String(key)
```

So every missing key currently renders the reviewed English string rather than a raw key. This is
intentional and safe, but it means the 74 keys below are **not localised** in any of the nine
languages.

## Missing keys (74, identical in every non-English dictionary)

### Emergency / provider safety (2)

- `emergencyOutsideIndia`
- `providerDataNotice`

### Wellness / wearable insights (29)

- `mlExperimentalLabel`
- `mlEstimateLabel`
- `mlLimitationsTitle`
- `dailyInsights`
- `weeklyInsights`
- `trend30`
- `trend90`
- `periodDaily`
- `periodWeekly`
- `period30`
- `period90`
- `deviceNotConnectedTitle`
- `deviceNotConnectedBody`
- `wearableDemoLabel`
- `sourceLabelWearable`
- `sourceLabelManual`
- `dataCoverage`
- `sampleCount`
- `missingDataLabel`
- `noDataYet`
- `couldNotLoad`
- `insufficientDataTitle`
- `insufficientDataBody`
- `wellnessSourceTitle`
- `wearableSourceTitle`
- `wellnessSourceSubtitle`
- `wearableSourceSubtitle`
- `wellnessInsightsTitle`
- `wearableInsightsTitle`
- `wearableEmptyHint`

### Premium / trial (10)

- `premiumRequiredTitle`
- `premiumRequiredBody`
- `trialActiveLabel`
- `trialExpiredLabel`
- `startFreeTrial`
- `freeTrialNotice`
- `premiumPriceLabel`
- `generatedReportRange`
- `reportSourceWellness`
- `reportSourceWearable`

### Authentication (2)

- `showPassword`
- `hidePassword`

### Navigation / layout (21)

- `navInsights`
- `navWellnessInsights`
- `navWearableInsights`
- `navDashboard`
- `navTrackers`
- `navExercise`
- `navWellness`
- `navGrowth`
- `navInsightsGroup`
- `navSupport`
- `navApp`
- `openMenu`
- `closeMenu`
- `collapseSidebar`
- `expandSidebar`
- `primaryNavigation`
- `appearanceLabel`
- `appearanceDesc`
- `themeSystem`
- `themeLight`
- `themeDark`

### Appearance / release notes (9)

- `active`
- `effectiveTheme`
- `whatsNew`
- `whatsNewTitle`
- `whatsNewDesc`
- `viewNotes`
- `dismiss`
- `done`
- `appVersionLabel`

> Count check: 2 + 30 + 10 + 2 + 21 + 9 = 74. (`wellness/wearable insights` contains 30 keys
> including `couldNotLoad`; the table above is grouped for reviewers.)

## Review status

- **The 492 populated strings in each language were pre-existing.** They were not re-reviewed by a
  native speaker during this task, so they must not be described as "professionally reviewed".
- **The 74 missing keys require human translation.** They cover safety notices, premium state,
  navigation labels, and wellness-insight caveats. Machine translation was deliberately not used,
  because a mistranslated emergency/provider notice is a safety risk.
- English fallback means the app is usable in every language today, with English shown for the 74
  gaps.

## Recommended follow-up

1. Translate the 74 keys with a reviewed translator, in this priority order:
   emergency/provider notice → wellness caveats → premium/trial → navigation → release notes.
2. Add a CI check that fails when `Object.keys(english)` gains a key that is missing from every
   locale (or explicitly allow-list intentional English-only keys).
3. Keep the existing runtime English fallback; it is the correct safety net.

## Key-to-component map and criticality (all 74 keys)

Usage was extracted with `tsx`/ripgrep by matching explicit `t("key")` calls (and keyed config objects) in `client/src`, excluding the dictionaries themselves. A key with no hit is defined in English but not referenced by the current UI; it still needs a translation decision before it is used.

| # | Key | Class | Used by |
| ---: | --- | --- | --- |
| 1 | `deviceNotConnectedBody` | Safety-critical | `client/src/pages/HealthDashboard.tsx`<br>`client/src/pages/Insights.tsx` |
| 2 | `deviceNotConnectedTitle` | Safety-critical | `client/src/pages/HealthDashboard.tsx`<br>`client/src/pages/Insights.tsx` |
| 3 | `emergencyOutsideIndia` | Safety-critical | `client/src/pages/FindHelp.tsx` |
| 4 | `hidePassword` | Safety-critical | `client/src/pages/Landing.tsx` |
| 5 | `insufficientDataBody` | Safety-critical | `client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx` |
| 6 | `insufficientDataTitle` | Safety-critical | `client/src/pages/Insights.tsx` |
| 7 | `mlEstimateLabel` | Safety-critical | `client/src/components/MlInsightsCard.tsx` |
| 8 | `mlExperimentalLabel` | Safety-critical | `client/src/components/MlInsightsCard.tsx` |
| 9 | `mlLimitationsTitle` | Safety-critical | `client/src/components/MlInsightsCard.tsx` |
| 10 | `providerDataNotice` | Safety-critical | `client/src/pages/FindHelp.tsx` |
| 11 | `showPassword` | Safety-critical | `client/src/pages/Landing.tsx` |
| 12 | `wearableDemoLabel` | Safety-critical | `client/src/pages/Insights.tsx` |
| 13 | `closeMenu` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 14 | `collapseSidebar` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 15 | `expandSidebar` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 16 | `navApp` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 17 | `navDashboard` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 18 | `navExercise` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 19 | `navGrowth` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 20 | `navInsights` | Navigation-critical | `_not referenced in current client code_` |
| 21 | `navInsightsGroup` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 22 | `navSupport` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 23 | `navTrackers` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 24 | `navWearableInsights` | Navigation-critical | `client/src/components/NotificationPreferences.tsx`<br>`client/src/components/Sidebar.tsx`<br>`client/src/pages/HealthDashboard.tsx` |
| 25 | `navWellness` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 26 | `navWellnessInsights` | Navigation-critical | `client/src/components/NotificationPreferences.tsx`<br>`client/src/components/Sidebar.tsx`<br>`client/src/pages/HealthDashboard.tsx`<br>`client/src/pages/Insights.tsx` |
| 27 | `openMenu` | Navigation-critical | `client/src/components/Layout.tsx` |
| 28 | `primaryNavigation` | Navigation-critical | `client/src/components/Sidebar.tsx` |
| 29 | `active` | Ordinary | `client/src/pages/Settings.tsx` |
| 30 | `appearanceDesc` | Ordinary | `client/src/pages/Settings.tsx` |
| 31 | `appearanceLabel` | Ordinary | `client/src/pages/Settings.tsx` |
| 32 | `appVersionLabel` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 33 | `couldNotLoad` | Ordinary | `client/src/pages/Dashboard.tsx` |
| 34 | `dailyInsights` | Ordinary | `_not referenced in current client code_` |
| 35 | `dataCoverage` | Ordinary | `client/src/pages/Insights.tsx` |
| 36 | `dismiss` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 37 | `done` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 38 | `effectiveTheme` | Ordinary | `client/src/pages/Settings.tsx` |
| 39 | `freeTrialNotice` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/Trends90Days.tsx` |
| 40 | `generatedReportRange` | Ordinary | `client/src/pages/Insights.tsx` |
| 41 | `missingDataLabel` | Ordinary | `client/src/pages/Insights.tsx` |
| 42 | `noDataYet` | Ordinary | `client/src/pages/Dashboard.tsx`<br>`client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx` |
| 43 | `period30` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx` |
| 44 | `period90` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx` |
| 45 | `periodDaily` | Ordinary | `client/src/pages/Insights.tsx` |
| 46 | `periodWeekly` | Ordinary | `client/src/pages/Insights.tsx` |
| 47 | `premiumPriceLabel` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/Trends90Days.tsx` |
| 48 | `premiumRequiredBody` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx`<br>`client/src/pages/Trends90Days.tsx` |
| 49 | `premiumRequiredTitle` | Ordinary | `client/src/pages/Insights.tsx`<br>`client/src/pages/ReportLibrary.tsx`<br>`client/src/pages/Trends90Days.tsx` |
| 50 | `reportSourceWearable` | Ordinary | `client/src/pages/ReportLibrary.tsx` |
| 51 | `reportSourceWellness` | Ordinary | `client/src/pages/ReportLibrary.tsx` |
| 52 | `sampleCount` | Ordinary | `client/src/pages/Insights.tsx` |
| 53 | `sourceLabelManual` | Ordinary | `_not referenced in current client code_` |
| 54 | `sourceLabelWearable` | Ordinary | `client/src/pages/Insights.tsx` |
| 55 | `startFreeTrial` | Ordinary | `_not referenced in current client code_` |
| 56 | `themeDark` | Ordinary | `client/src/pages/Settings.tsx` |
| 57 | `themeLight` | Ordinary | `client/src/pages/Settings.tsx` |
| 58 | `themeSystem` | Ordinary | `client/src/pages/Settings.tsx` |
| 59 | `trend30` | Ordinary | `client/src/pages/Dashboard.tsx`<br>`client/src/pages/ReportLibrary.tsx` |
| 60 | `trend90` | Ordinary | `client/src/pages/ReportLibrary.tsx` |
| 61 | `trialActiveLabel` | Ordinary | `_not referenced in current client code_` |
| 62 | `trialExpiredLabel` | Ordinary | `_not referenced in current client code_` |
| 63 | `viewNotes` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 64 | `wearableEmptyHint` | Ordinary | `client/src/pages/HealthDashboard.tsx`<br>`client/src/pages/Insights.tsx` |
| 65 | `wearableInsightsTitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 66 | `wearableSourceSubtitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 67 | `wearableSourceTitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 68 | `weeklyInsights` | Ordinary | `_not referenced in current client code_` |
| 69 | `wellnessInsightsTitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 70 | `wellnessSourceSubtitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 71 | `wellnessSourceTitle` | Ordinary | `client/src/pages/Insights.tsx` |
| 72 | `whatsNew` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 73 | `whatsNewDesc` | Ordinary | `client/src/components/ReleaseNotes.tsx` |
| 74 | `whatsNewTitle` | Ordinary | `client/src/components/ReleaseNotes.tsx` |

Counts: 12 safety-critical, 16 navigation-critical, 46 ordinary (total 74).

### Guard tests

`tests/localization-critical.test.ts` fails if:

1. a non-English locale's missing-key set differs from the reviewed 74-key list (so a new untranslated key cannot slip in silently);
2. a locale defines a key that English does not have, or contains an empty translation;
3. a safety/navigation-critical key is missing from a locale without being on the reviewed gap list.

English remains the complete base dictionary, and the runtime fallback (`dictionary[key] || english[key]`) is unchanged.
