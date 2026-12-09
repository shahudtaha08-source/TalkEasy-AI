/**
 * TalkEasy v6.5 — Custom colour utilities.
 *
 * Users may override the accent (primary), page background and card/surface
 * colours with a six-digit hex value. These helpers validate/normalise the
 * stored value, derive a readable foreground colour, and translate the hex
 * values into the HSL custom-property triplets used by Tailwind in this app.
 *
 * The functions in this module are deliberately pure (apart from the two
 * document/localStorage helpers at the bottom) so they can be unit-tested in
 * the project's existing node:test setup.
 */

export type CustomColorKey = "accentColor" | "backgroundColor" | "surfaceColor";

export interface CustomColorPreferences {
  accentColor: string | null;
  backgroundColor: string | null;
  surfaceColor: string | null;
}

export const CUSTOM_COLOR_KEYS: readonly CustomColorKey[] = [
  "accentColor",
  "backgroundColor",
  "surfaceColor",
] as const;

const HEX6_RE = /^#[0-9a-fA-F]{6}$/;
const HEX3_RE = /^#[0-9a-fA-F]{3}$/;

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

/**
 * Accepts `#rrggbb`, `rrggbb`, `#rgb` or `rgb` and returns a lower-case
 * `#rrggbb` string. Anything else (including the empty string) returns null.
 */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;

  if (HEX6_RE.test(withHash)) return withHash.toLowerCase();
  if (HEX3_RE.test(withHash)) {
    const r = withHash.charAt(1);
    const g = withHash.charAt(2);
    const b = withHash.charAt(3);
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function isValidHexColor(value: unknown): value is string {
  return normalizeHexColor(value) !== null;
}

export function hexToRgb(value: string): RgbColor | null {
  const hex = normalizeHexColor(value);
  if (!hex) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / delta) % 6;
        break;
      case gn:
        h = (bn - rn) / delta + 2;
        break;
      default:
        h = (rn - gn) / delta + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h),
    s: Math.round(Math.max(0, Math.min(1, s)) * 100),
    l: Math.round(Math.max(0, Math.min(1, l)) * 100),
  };
}

/** Returns the `H S% L%` triplet Tailwind expects inside `hsl(var(--x))`. */
export function hexToHslTriplet(value: string): string | null {
  const rgb = hexToRgb(value);
  if (!rgb) return null;
  const { h, s, l } = rgbToHsl(rgb);
  return `${h} ${s}% ${l}%`;
}

export function relativeLuminance(value: string): number | null {
  const rgb = hexToRgb(value);
  if (!rgb) return null;
  const channel = (component: number) => {
    const c = component / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const WHITE = "#ffffff";
const NEAR_BLACK = "#111827";

/**
 * Picks readable text for a background, preferring the softer near-black for
 * light surfaces and white for dark surfaces. For mid-tone backgrounds where
 * neither reaches WCAG AA, it falls back to pure black/white, whose maximum
 * minimum contrast is ~4.58:1. Invalid backgrounds fall back to white.
 */
export function pickReadableForeground(background: string): string {
  const whiteContrast = contrastRatio(background, WHITE);
  if (whiteContrast === null) return WHITE;

  const darkContrast = contrastRatio(background, NEAR_BLACK) ?? 0;
  if (darkContrast >= 4.5) return NEAR_BLACK;
  if (whiteContrast >= 4.5) return WHITE;

  const pureBlackContrast = contrastRatio(background, "#000000") ?? 0;
  return pureBlackContrast >= whiteContrast ? "#000000" : WHITE;
}

/** Linear RGB mix. `weight` is the amount of `b` (0 = all a, 1 = all b). */
export function mixHex(a: string, b: string, weight: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  if (!ca || !cb) return normalizeHexColor(a) ?? WHITE;
  const w = Math.max(0, Math.min(1, weight));
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * w,
    g: ca.g + (cb.g - ca.g) * w,
    b: ca.b + (cb.b - ca.b) * w,
  });
}

export function readStoredCustomColors(storage?: Pick<Storage, "getItem">): CustomColorPreferences {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return emptyCustomColors();
  try {
    return {
      accentColor: normalizeHexColor(store.getItem("talkeasy_accent_color")),
      backgroundColor: normalizeHexColor(store.getItem("talkeasy_background_color")),
      surfaceColor: normalizeHexColor(store.getItem("talkeasy_surface_color")),
    };
  } catch {
    return emptyCustomColors();
  }
}

export function writeStoredCustomColors(
  colors: CustomColorPreferences,
  storage?: Pick<Storage, "setItem" | "removeItem">,
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return;
  try {
    const entries: [CustomColorKey, string][] = [
      ["accentColor", "talkeasy_accent_color"],
      ["backgroundColor", "talkeasy_background_color"],
      ["surfaceColor", "talkeasy_surface_color"],
    ];
    for (const [key, storageKey] of entries) {
      const normalized = normalizeHexColor(colors[key]);
      if (normalized) store.setItem(storageKey, normalized);
      else store.removeItem(storageKey);
    }
  } catch {
    /* storage unavailable — custom colours remain in-memory */
  }
}

export function emptyCustomColors(): CustomColorPreferences {
  return { accentColor: null, backgroundColor: null, surfaceColor: null };
}

export function normalizeCustomColors(
  input: Partial<CustomColorPreferences> | null | undefined,
): CustomColorPreferences {
  return {
    accentColor: normalizeHexColor(input?.accentColor),
    backgroundColor: normalizeHexColor(input?.backgroundColor),
    surfaceColor: normalizeHexColor(input?.surfaceColor),
  };
}

/**
 * Every inline custom property this module may set. Clearing the whole list
 * before applying a new set is what makes “use palette default” work: removing
 * the inline overrides lets the palette/base CSS take over again.
 */
export const MANAGED_CUSTOM_COLOR_VARIABLES = [
  "--primary",
  "--primary-foreground",
  "--primary-border",
  "--ring",
  "--chart-1",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--sidebar-primary-border",
  "--sidebar-ring",
  "--accent",
  "--accent-foreground",
  "--accent-border",
  "--sidebar-accent",
  "--sidebar-accent-foreground",
  "--sidebar-accent-border",
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--card-border",
  "--popover",
  "--popover-foreground",
  "--popover-border",
  "--sidebar",
  "--sidebar-foreground",
  "--sidebar-border",
  "--border",
  "--input",
  "--muted",
  "--muted-foreground",
  "--muted-border",
  "--secondary",
  "--secondary-foreground",
  "--secondary-border",
] as const;

/**
 * Derives CSS custom properties for the supplied custom colours.
 *
 * - Accent overrides only affect the accent/primary family.
 * - Background/surface overrides derive readable foreground, border, muted and
 *   secondary colours from the chosen colour so text remains legible without
 *   the user having to pick every token.
 * - Invalid values are ignored, leaving the preset palette/base CSS in place.
 */
export function deriveCustomColorVariables(
  colors: Partial<CustomColorPreferences> | null | undefined,
  effectiveTheme: "light" | "dark",
): Record<string, string> {
  const { accentColor, backgroundColor, surfaceColor } = normalizeCustomColors(colors);
  const vars: Record<string, string> = {};

  const accent = accentColor;
  if (accent) {
    const accentTriplet = hexToHslTriplet(accent);
    const accentForeground = pickReadableForeground(accent);
    if (accentTriplet) {
      vars["--primary"] = accentTriplet;
      vars["--primary-foreground"] = hexToHslTriplet(accentForeground) ?? "0 0% 100%";
      vars["--primary-border"] = `hsl(${accentTriplet})`;
      vars["--ring"] = accentTriplet;
      vars["--chart-1"] = accentTriplet;
      vars["--sidebar-primary"] = accentTriplet;
      vars["--sidebar-primary-foreground"] = vars["--primary-foreground"];
      vars["--sidebar-primary-border"] = `hsl(${accentTriplet})`;
      vars["--sidebar-ring"] = accentTriplet;

      // A subdued version of the accent for active/selected backgrounds.
      const accentSurface = mixHex(
        accent,
        effectiveTheme === "dark" ? "#0b1220" : "#ffffff",
        effectiveTheme === "dark" ? 0.72 : 0.82,
      );
      const accentSurfaceTriplet = hexToHslTriplet(accentSurface);
      if (accentSurfaceTriplet) {
        const accentSurfaceForeground = pickReadableForeground(accentSurface);
        vars["--accent"] = accentSurfaceTriplet;
        vars["--accent-foreground"] =
          hexToHslTriplet(accentSurfaceForeground) ?? vars["--primary-foreground"];
        vars["--accent-border"] = `hsl(${accentSurfaceTriplet})`;
        vars["--sidebar-accent"] = accentSurfaceTriplet;
        vars["--sidebar-accent-foreground"] = vars["--accent-foreground"];
        vars["--sidebar-accent-border"] = `hsl(${accentSurfaceTriplet})`;
      }
    }
  }

  const background = backgroundColor;
  const surface =
    surfaceColor ??
    (background
      ? mixHex(background, pickReadableForeground(background), effectiveTheme === "dark" ? 0.06 : 0.03)
      : null);

  if (background) {
    const backgroundTriplet = hexToHslTriplet(background);
    const foreground = pickReadableForeground(background);
    const foregroundTriplet = hexToHslTriplet(foreground);
    if (backgroundTriplet && foregroundTriplet) {
      const border = mixHex(background, foreground, 0.18);
      const borderTriplet = hexToHslTriplet(border);
      vars["--background"] = backgroundTriplet;
      vars["--foreground"] = foregroundTriplet;
      vars["--sidebar"] = backgroundTriplet;
      vars["--sidebar-foreground"] = foregroundTriplet;
      if (borderTriplet) {
        vars["--border"] = borderTriplet;
        vars["--input"] = borderTriplet;
        vars["--sidebar-border"] = borderTriplet;
      }
      vars["--muted"] = hexToHslTriplet(mixHex(background, foreground, 0.08)) ?? borderTriplet ?? backgroundTriplet;
      vars["--muted-foreground"] =
        hexToHslTriplet(mixHex(background, foreground, 0.45)) ?? foregroundTriplet;
      vars["--secondary"] =
        hexToHslTriplet(mixHex(background, foreground, 0.12)) ?? backgroundTriplet;
      vars["--secondary-foreground"] =
        hexToHslTriplet(mixHex(background, foreground, 0.82)) ?? foregroundTriplet;
    }
  }

  if (surface) {
    const surfaceTriplet = hexToHslTriplet(surface);
    const surfaceForeground = pickReadableForeground(surface);
    const surfaceForegroundTriplet = hexToHslTriplet(surfaceForeground);
    if (surfaceTriplet && surfaceForegroundTriplet) {
      const surfaceBorder = mixHex(surface, surfaceForeground, 0.16);
      const surfaceBorderTriplet = hexToHslTriplet(surfaceBorder);
      vars["--card"] = surfaceTriplet;
      vars["--card-foreground"] = surfaceForegroundTriplet;
      vars["--popover"] = surfaceTriplet;
      vars["--popover-foreground"] = surfaceForegroundTriplet;
      if (surfaceBorderTriplet) {
        vars["--card-border"] = `hsl(${surfaceBorderTriplet})`;
        vars["--popover-border"] = `hsl(${surfaceBorderTriplet})`;
        if (!background) {
          vars["--border"] = surfaceBorderTriplet;
          vars["--input"] = surfaceBorderTriplet;
        }
      }
      if (!background) {
        vars["--sidebar"] = surfaceTriplet;
        vars["--sidebar-foreground"] = surfaceForegroundTriplet;
        vars["--sidebar-border"] = surfaceBorderTriplet
          ? `hsl(${surfaceBorderTriplet})`
          : vars["--border"] ?? "";
      }
    }
  }

  return vars;
}

/**
 * Applies custom colours as inline CSS variables on the document element.
 * Inline variables have a higher priority than the `[data-palette]` rules in
 * index.css, which is exactly what we need for user overrides. Calling this
 * with no custom colours removes the overrides and restores the palette.
 */
export function applyCustomColorVariables(
  colors: Partial<CustomColorPreferences> | null | undefined,
  effectiveTheme: "light" | "dark",
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const property of MANAGED_CUSTOM_COLOR_VARIABLES) {
    root.style.removeProperty(property);
  }
  const vars = deriveCustomColorVariables(colors, effectiveTheme);
  for (const [property, value] of Object.entries(vars)) {
    if (value) root.style.setProperty(property, value);
  }
}
