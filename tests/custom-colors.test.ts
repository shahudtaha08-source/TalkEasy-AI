/**
 * Unit tests for the custom-colour helpers introduced in the v6.5 frontend
 * repair batch. These are pure functions, so they can be tested in the existing
 * node:test setup without a DOM.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MANAGED_CUSTOM_COLOR_VARIABLES,
  contrastRatio,
  deriveCustomColorVariables,
  emptyCustomColors,
  hexToHslTriplet,
  hexToRgb,
  isValidHexColor,
  mixHex,
  normalizeCustomColors,
  normalizeHexColor,
  pickReadableForeground,
  relativeLuminance,
  rgbToHex,
} from "../client/src/lib/custom-colors";

test("normalizeHexColor accepts and normalises six- and three-digit hex", () => {
  assert.equal(normalizeHexColor("#AABBCC"), "#aabbcc");
  assert.equal(normalizeHexColor("aabbcc"), "#aabbcc");
  assert.equal(normalizeHexColor("#abc"), "#aabbcc");
  assert.equal(normalizeHexColor("  #Ff0000  "), "#ff0000");
});

test("normalizeHexColor rejects missing and invalid values", () => {
  assert.equal(normalizeHexColor(null), null);
  assert.equal(normalizeHexColor(undefined), null);
  assert.equal(normalizeHexColor(123), null);
  assert.equal(normalizeHexColor(""), null);
  assert.equal(normalizeHexColor("   "), null);
  assert.equal(normalizeHexColor("#gggggg"), null);
  assert.equal(normalizeHexColor("#12345"), null);
  assert.equal(normalizeHexColor("rgb(0,0,0)"), null);
});

test("isValidHexColor validates normalised hex values", () => {
  assert.equal(isValidHexColor("#123456"), true);
  assert.equal(isValidHexColor("#abc"), true);
  assert.equal(isValidHexColor("nope"), false);
});

test("hexToRgb and rgbToHex round-trip", () => {
  assert.deepEqual(hexToRgb("#ff8800"), { r: 255, g: 136, b: 0 });
  assert.equal(rgbToHex({ r: 255, g: 136, b: 0 }), "#ff8800");
  assert.equal(hexToRgb("invalid"), null);
});

test("hexToHslTriplet produces the space-separated HSL triplets used by CSS variables", () => {
  assert.equal(hexToHslTriplet("#ff0000"), "0 100% 50%");
  assert.equal(hexToHslTriplet("#000000"), "0 0% 0%");
  assert.equal(hexToHslTriplet("#ffffff"), "0 0% 100%");
  assert.equal(hexToHslTriplet("not-a-colour"), null);
});

test("relative luminance and contrast ratio match WCAG reference values", () => {
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.equal(relativeLuminance("#000000"), 0);
  assert.equal(contrastRatio("#ffffff", "#000000"), 21);
  const ratio = contrastRatio("#777777", "#ffffff");
  assert.ok(ratio !== null && ratio > 4.4 && ratio < 4.9);
  assert.equal(contrastRatio("not-a-colour", "#ffffff"), null);
});

test("pickReadableForeground returns a readable foreground that meets WCAG AA", () => {
  assert.equal(pickReadableForeground("#000000"), "#ffffff");
  assert.equal(pickReadableForeground("#ffffff"), "#111827");
  assert.equal(pickReadableForeground("#ffdd00"), "#111827");
  assert.equal(pickReadableForeground("not-a-colour"), "#ffffff");

  for (const background of ["#36ab97", "#777777", "#123456", "#ffe4e6", "#1e293b"]) {
    const foreground = pickReadableForeground(background);
    const ratio = contrastRatio(background, foreground);
    assert.ok(ratio !== null && ratio >= 4.5, `${background} should meet AA with ${foreground}`);
  }
});

test("mixHex interpolates between colours", () => {
  assert.equal(mixHex("#000000", "#ffffff", 0), "#000000");
  assert.equal(mixHex("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mixHex("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mixHex("not-a-colour", "#ffffff", 0.5), "#ffffff");
  // "bad" is a valid three-digit hex shorthand (#bbaadd), not an invalid value.
  assert.equal(mixHex("bad", "#ffffff", 0.5), "#ddd5ee");
});

test("normalizeCustomColors and emptyCustomColors handle missing/invalid values", () => {
  assert.deepEqual(normalizeCustomColors(null), emptyCustomColors());
  assert.deepEqual(
    normalizeCustomColors({ accentColor: "#ABCDEF", backgroundColor: "oops", surfaceColor: null }),
    { accentColor: "#abcdef", backgroundColor: null, surfaceColor: null },
  );
});

test("no custom colours produce no inline variables (preset palette remains)", () => {
  assert.deepEqual(deriveCustomColorVariables(null, "light"), {});
  assert.deepEqual(deriveCustomColorVariables({}, "dark"), {});
  assert.deepEqual(
    deriveCustomColorVariables(
      { accentColor: "not-a-colour", backgroundColor: "", surfaceColor: "zzzzzz" },
      "light",
    ),
    {},
  );
});

test("custom accent overrides the primary family and derives a readable foreground", () => {
  const vars = deriveCustomColorVariables({ accentColor: "#ff0000" }, "light");

  assert.equal(vars["--primary"], "0 100% 50%");
  assert.equal(vars["--primary-foreground"], "0 0% 0%");
  assert.equal(vars["--ring"], "0 100% 50%");
  assert.equal(vars["--sidebar-primary"], "0 100% 50%");
  assert.equal(vars["--chart-1"], "0 100% 50%");
  assert.ok(vars["--accent"]);
  assert.ok(vars["--accent-foreground"]);
});

test("background override derives readable text, border and muted tokens", () => {
  const vars = deriveCustomColorVariables({ backgroundColor: "#000000" }, "dark");

  assert.equal(vars["--background"], "0 0% 0%");
  assert.equal(vars["--foreground"], "0 0% 100%");
  assert.equal(vars["--sidebar"], "0 0% 0%");
  assert.equal(vars["--sidebar-foreground"], "0 0% 100%");
  assert.ok(vars["--border"]);
  assert.ok(vars["--input"]);
  assert.ok(vars["--muted"]);
  assert.ok(vars["--muted-foreground"]);
  assert.ok(vars["--secondary"]);
  assert.ok(vars["--secondary-foreground"]);
});

test("background override keeps text readable for light colours", () => {
  const vars = deriveCustomColorVariables({ backgroundColor: "#ffffff" }, "light");

  assert.equal(vars["--background"], "0 0% 100%");
  assert.equal(vars["--foreground"], "221 39% 11%");
});

test("surface override derives card/popover tokens and a derived surface when absent", () => {
  const vars = deriveCustomColorVariables({ surfaceColor: "#123456" }, "light");

  assert.ok(vars["--card"]);
  assert.equal(vars["--card"], vars["--popover"]);
  assert.ok(vars["--card-foreground"]);
  assert.ok(vars["--popover-foreground"]);
  assert.ok(vars["--card-border"]);
  assert.ok(vars["--popover-border"]);
});

test("custom accent + background + surface do not overwrite each other", () => {
  const vars = deriveCustomColorVariables(
    { accentColor: "#00ff00", backgroundColor: "#000000", surfaceColor: "#202020" },
    "light",
  );

  assert.equal(vars["--primary"], "120 100% 50%");
  assert.equal(vars["--background"], "0 0% 0%");
  assert.ok(vars["--card"]);
  assert.notEqual(vars["--card"], vars["--background"]);
});

test("the managed variable list covers all variables the utility may write", () => {
  const keys = Object.keys(
    deriveCustomColorVariables(
      { accentColor: "#ff0000", backgroundColor: "#ffffff", surfaceColor: "#fafafa" },
      "dark",
    ),
  );
  for (const key of keys) {
    assert.ok(
      (MANAGED_CUSTOM_COLOR_VARIABLES as readonly string[]).includes(key),
      `${key} must be cleared before a new custom colour set is applied`,
    );
  }
});
