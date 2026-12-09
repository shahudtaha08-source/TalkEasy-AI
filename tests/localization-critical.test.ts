/**
 * Localization safety net.
 *
 * The app intentionally falls back to English for untranslated keys, but a new
 * safety-critical string must never silently ship only in English without being
 * added to the reviewed gap list. This test pins the exact known gaps. If a
 * developer adds a new English key, the test fails and forces a conscious
 * decision: translate it, or document why it is intentionally English-only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { english } from "../client/src/i18n/english";
import { hindi } from "../client/src/i18n/lang/hindi";
import { urdu } from "../client/src/i18n/lang/urdu";
import { marathi } from "../client/src/i18n/lang/marathi";
import { tamil } from "../client/src/i18n/lang/tamil";
import { telugu } from "../client/src/i18n/lang/telugu";
import { malayalam } from "../client/src/i18n/lang/malayalam";
import { kannada } from "../client/src/i18n/lang/kannada";
import { bengali } from "../client/src/i18n/lang/bengali";
import { gujarati } from "../client/src/i18n/lang/gujarati";

const DICTIONARIES = {
  Hindi: hindi,
  Urdu: urdu,
  Marathi: marathi,
  Tamil: tamil,
  Telugu: telugu,
  Malayalam: malayalam,
  Kannada: kannada,
  Bengali: bengali,
  Gujarati: gujarati,
} as const;

/** Exact 74 keys documented in docs/localization-coverage.md. */
const KNOWN_MISSING = new Set([
  "emergencyOutsideIndia",
  "providerDataNotice",
  "mlExperimentalLabel",
  "mlEstimateLabel",
  "mlLimitationsTitle",
  "showPassword",
  "hidePassword",
  "navInsights",
  "navWellnessInsights",
  "navWearableInsights",
  "wellnessSourceTitle",
  "wearableSourceTitle",
  "wellnessSourceSubtitle",
  "wearableSourceSubtitle",
  "dailyInsights",
  "weeklyInsights",
  "trend30",
  "trend90",
  "periodDaily",
  "periodWeekly",
  "period30",
  "period90",
  "deviceNotConnectedTitle",
  "deviceNotConnectedBody",
  "wearableDemoLabel",
  "sourceLabelWearable",
  "sourceLabelManual",
  "dataCoverage",
  "sampleCount",
  "missingDataLabel",
  "noDataYet",
  "couldNotLoad",
  "insufficientDataTitle",
  "insufficientDataBody",
  "premiumRequiredTitle",
  "premiumRequiredBody",
  "trialActiveLabel",
  "trialExpiredLabel",
  "startFreeTrial",
  "freeTrialNotice",
  "premiumPriceLabel",
  "wellnessInsightsTitle",
  "wearableInsightsTitle",
  "wearableEmptyHint",
  "generatedReportRange",
  "reportSourceWellness",
  "reportSourceWearable",
  "openMenu",
  "closeMenu",
  "collapseSidebar",
  "expandSidebar",
  "primaryNavigation",
  "appearanceLabel",
  "appearanceDesc",
  "themeSystem",
  "themeLight",
  "themeDark",
  "active",
  "effectiveTheme",
  "navDashboard",
  "navTrackers",
  "navExercise",
  "navWellness",
  "navGrowth",
  "navInsightsGroup",
  "navSupport",
  "navApp",
  "whatsNew",
  "whatsNewTitle",
  "whatsNewDesc",
  "viewNotes",
  "dismiss",
  "done",
  "appVersionLabel",
]);

/** Safety, trust and navigation strings that must never be silently untranslated. */
const CRITICAL_KEYS = [
  "emergencyOutsideIndia",
  "providerDataNotice",
  "mlLimitationsTitle",
  "deviceNotConnectedBody",
  "wearableDemoLabel",
  "insufficientDataBody",
  "navDashboard",
  "navTrackers",
  "navSupport",
  "openMenu",
  "closeMenu",
  "primaryNavigation",
] as const;

test("English remains the single, complete base dictionary", () => {
  assert.ok(Object.keys(english).length >= 566);
  for (const key of Object.keys(english)) {
    assert.equal(typeof (english as Record<string, string>)[key], "string", `${key} must be a string`);
    assert.notEqual((english as Record<string, string>)[key].trim(), "", `${key} must not be empty`);
  }
});

test("every locale has exactly the reviewed gap list, no silent additions", () => {
  for (const [language, dictionary] of Object.entries(DICTIONARIES)) {
    const keys = Object.keys(dictionary);
    const missing = Object.keys(english).filter((key) => !(key in dictionary));
    const extras = keys.filter((key) => !(key in english));
    const empty = keys.filter((key) => {
      const value = (dictionary as Record<string, string>)[key];
      return typeof value !== "string" || value.trim() === "";
    });

    assert.deepEqual(
      [...missing].sort(),
      [...KNOWN_MISSING].sort(),
      `${language} missing keys must exactly match docs/localization-coverage.md`,
    );
    assert.deepEqual(extras, [], `${language} must not define keys absent from English`);
    assert.deepEqual(empty, [], `${language} must not contain empty translations`);
  }
});

test("critical safety and navigation keys are either translated or explicitly in the gap list", () => {
  for (const key of CRITICAL_KEYS) {
    assert.ok(key in english, `${key} must exist in English`);
    assert.notEqual(english[key].trim(), "", `${key} must not be empty in English`);

    for (const [language, dictionary] of Object.entries(DICTIONARIES)) {
      const translated = key in dictionary && String((dictionary as Record<string, string>)[key]).trim() !== "";
      if (!translated) {
        assert.ok(
          KNOWN_MISSING.has(key),
          `${language} is missing critical key ${key} but it is not in the reviewed gap list`,
        );
      }
    }
  }
});
