/**
 * TalkEasy release notes.
 *
 * Release content is kept separate from application logic here so future
 * releases (6.5, 6.6, 6.7, 7.x ...) can add a new entry to `RELEASE_NOTES`
 * without touching any UI or hook code. Entries are ordered newest first.
 *
 * Each entry must include a `version` that matches a real deployed release.
 * Never fabricate an entry for a version that has not been shipped.
 */

export interface ReleaseNotesSection {
  title: string;
  items: string[];
}

export interface ReleaseNotesEntry {
  /** Semantic version of the release (e.g. "6.4.0"). */
  version: string;
  /** Human-readable release date (ISO). */
  date: string;
  /** Banner/heading shown in the announcement. */
  title: string;
  /** Organized sections. */
  sections: ReleaseNotesSection[];
}

export const RELEASE_NOTES: ReleaseNotesEntry[] = [
  {
    version: "6.6.0",
    date: "2026-12-07",
    title: "What's New in TalkEasy 6.6?",
    sections: [
      {
        title: "Improvements",
        items: [
          "Dashboard navigation now opens the Dashboard page reliably from both mobile and desktop navigation.",
          "Trackers now use an expandable submenu so each tracker can be opened directly from the sidebar.",
          "Product branding updated to TalkEasy across the app experience.",
          "Current app version references updated to 6.6.0.",
        ],
      },
      {
        title: "Performance",
        items: [
          "Route-level code splitting and lazy loading reduce the initial app download.",
          "Vendor chunks and static asset caching improve repeat-visit loading.",
          "Language packs load on demand while English remains immediately available.",
        ],
      },
    ],
  },
  {
    version: "6.5.0",
    date: "2026-11-03",
    title: "What's New in TalkEasy 6.5?",
    sections: [
      {
        title: "New Features",
        items: [
          "Notification and background reminder architecture with server-side scheduling.",
          "Water, sleep, mood, stress, exercise and habit reminders with configurable intervals.",
          "User-customizable interface with preset color palettes and layout preferences.",
          "Cross-device synchronization of user preferences and notification settings.",
          "Responsive design improvements for mobile, tablet, laptop and desktop.",
        ],
      },
      {
        title: "Improvements",
        items: [
          "Consistent responsive design tokens and spacing across all screen sizes.",
          "Theme system enhanced with Light, Dark and System-default modes.",
          "Dashboard widget customization with show/hide and reset-to-default.",
        ],
      },
      {
        title: "Bug Fixes",
        items: [
          "Fixed theme not applying correctly when OS prefers dark but user selects light.",
          "Fixed stale version labels showing 6.3.0 on landing page.",
        ],
      },
    ],
  },
  {
    version: "6.4.0",
    date: "2026-11-02",
    title: "What's New in TalkEasy 6.4?",
    sections: [
      {
        title: "New Features",
        items: [
          "New warm beige and soft cream visual theme with Light, Dark and System-default modes.",
          "Reorganized sidebar with a dedicated Trackers category (Mood, Sleep, Stress, Exercise, Water, Habits).",
          "New Exercise tracker page for logging phone-tracked activity sessions (camera recognition is not part of this release).",
        ],
      },
      {
        title: "Improvements",
        items: [
          "Consistent navigation with clear categories and active states.",
          "Appearance selector in Settings to choose your preferred theme.",
        ],
      },
      {
        title: "Bug Fixes",
        items: [
          "Resolved duplicate mood tracker navigation — the dashboard and sidebar now open the same experience.",
        ],
      },
    ],
  },
];

/**
 * Returns the newest release notes entry (the most recent shipped version).
 */
export function getLatestReleaseNotes(): ReleaseNotesEntry | undefined {
  return RELEASE_NOTES[0];
}

/**
 * Returns the entry for a specific version, if it exists.
 */
export function getReleaseNotes(version: string): ReleaseNotesEntry | undefined {
  return RELEASE_NOTES.find((e) => e.version === version);
}
