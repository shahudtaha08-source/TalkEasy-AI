import { useState, useEffect, useRef } from "react";
import { useUser, useUpdateUser } from "@/hooks/use-user";
import {
  Loader2, Globe, Clock, User, Phone, MapPin, Briefcase,
  DollarSign, ShieldAlert, Save, FileText, ExternalLink, Info, RotateCcw,
  Mail, MessageSquare, Star, Sun, Moon, Monitor, Settings as SettingsIcon
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/i18n/LanguageContext";
import { LanguageCode } from "@/i18n/translations";
import { isSidebarDisclaimerDismissed, restoreSidebarDisclaimer } from "@/lib/sidebar-disclaimer";
import { useTheme } from "@/hooks/use-theme";
import { ACCENT_PALETTES, type AccentPalette } from "@/lib/color-palettes";
import {
  normalizeHexColor,
  pickReadableForeground,
  contrastRatio,
  type CustomColorKey,
} from "@/lib/custom-colors";
import { NotificationPreferencesCard } from "@/components/NotificationPreferences";
import { InstallApp } from "@/components/InstallApp";
import { SUPPORT_EMAIL, SUPPORT_MAILTO, FEEDBACK_MAILTO, REVIEW_MAILTO } from "@/lib/contact";
import { cn } from "@/lib/utils";
import { ReleaseNotes } from "@/components/ReleaseNotes";
import { SidebarCustomizer } from "@/components/SidebarCustomizer";
import { useSidebarConfig } from "@/hooks/use-sidebar-config";
import { useReleaseNotes, APP_VERSION } from "@/hooks/use-release-notes";

const LANGUAGES: LanguageCode[] = [
  "English", "Hindi", "Urdu", "Marathi", "Tamil", 
  "Telugu", "Malayalam", "Kannada", "Bengali", "Gujarati"
];
const AGE_GROUPS = [
  "Teen (13-19)",
  "Young Adult (20-35)",
  "Adult (36-55)",
  "Senior (55+)"
];
const OCCUPATIONS = ["Student", "Working Professional", "Self-Employed", "Homemaker", "Retired", "Unemployed", "Other"];
const BUDGETS = ["Low (Free resources only)", "Medium (Under ₹500/session)", "High (₹500+ per session)"];

interface FormState {
  firstName: string;
  lastName: string;
  ageGroup: string;
  preferredLanguage: LanguageCode;
  emergencyContact: string;
  city: string;
  locality: string;
  budget: string;
  occupationType: string;
}

function Field({ label, icon: Icon, children }: { label: string; icon: typeof User; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
        <Icon className="w-4 h-4 text-primary" /> {label}
      </label>
      {children}
    </div>
  );
}

const inputCls = "w-full px-4 py-3 rounded-xl border-2 border-border bg-card focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none transition-all text-slate-900 dark:text-slate-100";
const selectCls = `${inputCls} cursor-pointer`;

/**
 * Defaults used only to seed the native colour picker. They mirror the CSS
 * palette and are never persisted unless the user actively picks a colour.
 */
const CUSTOM_COLOR_FALLBACKS: Record<CustomColorKey, string> = {
  accentColor: "#36ab97",
  backgroundColor: "#faf8f4",
  surfaceColor: "#fcfaf7",
};

const CUSTOM_COLOR_LABELS: Record<CustomColorKey, { label: string; description: string }> = {
  accentColor: {
    label: "Accent colour",
    description: "Buttons, links and active navigation. Replaces the preset accent.",
  },
  backgroundColor: {
    label: "Page background",
    description: "The main page canvas. Text and borders are derived for contrast.",
  },
  surfaceColor: {
    label: "Card surface",
    description: "Cards, popovers and the sidebar. Text is chosen automatically.",
  },
};

function CustomColorField({
  colorKey,
  value,
  onChange,
}: {
  colorKey: CustomColorKey;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { label, description } = CUSTOM_COLOR_LABELS[colorKey];
  const fallback = CUSTOM_COLOR_FALLBACKS[colorKey];
  const [draft, setDraft] = useState(value ?? "");
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(value ?? "");
    setError("");
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      onChange(null);
      setDraft("");
      setError("");
      return;
    }
    const normalized = normalizeHexColor(trimmed);
    if (!normalized) {
      // Invalid values do not break the theme; they simply clear the override
      // so the preset palette/base CSS remains in effect.
      onChange(null);
      setDraft("");
      setError("That is not a valid hex colour. The preset palette is being used instead.");
      return;
    }
    onChange(normalized);
    setDraft(normalized);
    setError("");
  };

  const effective = value ?? fallback;
  const foreground = pickReadableForeground(effective);
  const ratio = contrastRatio(effective, foreground);

  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setDraft("");
              setError("");
            }}
            className="text-xs font-medium text-primary hover:underline"
          >
            Use default
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={effective}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
            onChange(event.target.value);
          }}
          className="h-11 w-12 flex-shrink-0 cursor-pointer rounded-lg border border-border bg-transparent p-1"
        />
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
          placeholder={fallback}
          aria-label={`${label} hex value`}
          aria-invalid={Boolean(error)}
          className={cn(
            "min-w-0 flex-1 rounded-lg border-2 bg-background px-3 py-2 font-mono text-sm outline-none transition-colors focus:ring-4",
            error
              ? "border-destructive focus:ring-destructive/10"
              : "border-border focus:border-primary focus:ring-primary/10",
          )}
        />
      </div>
      <p className="text-xs text-muted-foreground">{description}</p>
      <p className="text-[11px] text-muted-foreground">
        Automatic text: {foreground === "#ffffff" ? "light" : "dark"}
        {ratio ? ` · contrast ${ratio.toFixed(1)}:1` : ""}
      </p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Settings() {
  const { t, language, setLanguage } = useTranslation();
  const {
    theme,
    effective,
    setTheme,
    palette,
    setPalette,
    customColors,
    setCustomColor,
    resetCustomColors,
    hasCustomColors,
  } = useTheme();
  const { data: user, isLoading } = useUser();
  const { mutate: updateUser, isPending } = useUpdateUser();
  const { toast } = useToast();
  const { config: sidebarConfig, isLoading: sidebarLoading, isSaving: sidebarSaving, hasError: sidebarError, updateConfig: handleSidebarConfigChange, resetConfig: handleSidebarReset, retrySave } = useSidebarConfig();

  const [disclaimerDismissed, setDisclaimerDismissed] = useState(() => isSidebarDisclaimerDismissed());

  const [form, setForm] = useState<FormState>({
    firstName: "",
    lastName: "",
    ageGroup: "Young Adult (20-35)",
    preferredLanguage: language,
    emergencyContact: "",
    city: "",
    locality: "",
    budget: BUDGETS[0],
    occupationType: "Student",
  });

  useEffect(() => {
    if (user) {
      setForm({
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        ageGroup: user.ageGroup || "Young Adult (20-35)",
        preferredLanguage: (user.preferredLanguage as LanguageCode) || language,
        emergencyContact: user.emergencyContact || "",
        city: user.city || "",
        locality: user.locality || "",
        budget: user.budget || BUDGETS[0],
        occupationType: user.occupationType || "Student",
      });
    }
  }, [user]);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const val = e.target.value;
    setForm(f => ({ ...f, [key]: val }));
    if (key === "preferredLanguage") {
      setLanguage(val as LanguageCode);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateUser(form, {
      onSuccess: () => toast({ title: "Settings saved successfully." }),
      onError: () => toast({ title: "Failed to save settings.", variant: "destructive" }),
    });
  };

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-96">
      <Loader2 className="animate-spin w-10 h-10 text-primary" />
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto animate-in fade-in duration-500 space-y-8">
      <div>
        <h1 className="text-4xl font-display font-bold text-slate-900 dark:text-white">{t("settingsTitle")}</h1>
        <p className="text-muted-foreground mt-2 text-lg">{t("settingsSubtitle")}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Profile */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <div className="flex items-center gap-5 pb-6 border-b border-border">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center text-primary-foreground shadow-lg text-2xl font-bold overflow-hidden flex-shrink-0">
              {user?.profileImageUrl ? (
                <img src={user.profileImageUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                form.firstName?.[0] || user?.username?.[0] || "U"
              )}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-lg text-slate-900 dark:text-white truncate">{user?.email || user?.username}</p>
              <p className="text-muted-foreground text-sm">Your TalkEasy account identity</p>
            </div>
          </div>

          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300">{t("personalDetails")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t("firstNameLabel")} icon={User}>
              <input type="text" value={form.firstName} onChange={set("firstName")} placeholder="First name" className={inputCls} />
            </Field>
            <Field label={t("lastNameLabel")} icon={User}>
              <input type="text" value={form.lastName} onChange={set("lastName")} placeholder="Last name" className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t("ageGroupLabel")} icon={Clock}>
              <select value={form.ageGroup} onChange={set("ageGroup")} className={selectCls}>
                {AGE_GROUPS.map(a => <option key={a}>{a}</option>)}
              </select>
            </Field>
            <Field label={t("preferredLanguageLabel")} icon={Globe}>
              <select value={form.preferredLanguage} onChange={set("preferredLanguage")} className={selectCls}>
                {LANGUAGES.map(l => <option key={l}>{l}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Occupation" icon={Briefcase}>
              <select value={form.occupationType} onChange={set("occupationType")} className={selectCls}>
                {OCCUPATIONS.map(o => <option key={o}>{o}</option>)}
              </select>
            </Field>
            <Field label="Monthly Support Budget" icon={DollarSign}>
              <select value={form.budget} onChange={set("budget")} className={selectCls}>
                {BUDGETS.map(b => <option key={b}>{b}</option>)}
              </select>
            </Field>
          </div>
        </section>

        {/* Location */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-primary" /> Location (used for Find Help)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t("cityLabel")} icon={MapPin}>
              <input type="text" value={form.city} onChange={set("city")} placeholder="e.g. Mumbai" className={inputCls} />
            </Field>
            <Field label="Locality / Area" icon={MapPin}>
              <input type="text" value={form.locality} onChange={set("locality")} placeholder="e.g. Andheri West" className={inputCls} />
            </Field>
          </div>
        </section>

        {/* Emergency Contact */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6 border-l-4 border-rose-400">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" /> {t("emergencyContactLabel")}
          </h2>
          <p className="text-sm text-muted-foreground -mt-3">
            Stored privately to present in times of emotional distress.
          </p>
          <Field label={t("emergencyContactLabel")} icon={Phone}>
            <input type="text" value={form.emergencyContact} onChange={set("emergencyContact")} placeholder="e.g. +91 99999 00000" className={inputCls} />
          </Field>
        </section>

        {/* Legal */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" /> Legal Information
          </h2>
          <div className="space-y-3">
            <a
              href="/privacy-policy"
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Privacy Policy</p>
                  <p className="text-xs text-muted-foreground">How we collect and use your data</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
            <a
              href="/terms"
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Terms & Conditions</p>
                  <p className="text-xs text-muted-foreground">Rules and guidelines for using TalkEasy</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
            <a
              href="/cookie-policy"
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Cookie Policy</p>
                  <p className="text-xs text-muted-foreground">Information about cookies we use</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
            <a
              href="/cookie-preferences"
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Cookie Preferences</p>
                  <p className="text-xs text-muted-foreground">Manage your cookie settings</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
          </div>
        </section>

        {/* Appearance / theme */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Monitor className="w-4 h-4 text-primary" /> {t("appearanceLabel")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("appearanceDesc")}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { value: "system", label: t("themeSystem"), icon: <Monitor className="w-5 h-5" /> },
              { value: "light", label: t("themeLight"), icon: <Sun className="w-5 h-5" /> },
              { value: "dark", label: t("themeDark"), icon: <Moon className="w-5 h-5" /> },
            ].map((option) => {
              const active = theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setTheme(option.value as "light" | "dark" | "system")}
                  aria-pressed={active}
                  className={cn(
                    "flex flex-col items-center gap-2 p-3 rounded-xl border transition-colors",
                    active
                      ? "bg-primary/10 border-primary/30 text-primary shadow-lg shadow-primary/20"
                      : "bg-card border-background text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {option.icon}
                  <span className="text-sm font-medium">{option.label}</span>
                  {active && <span className="text-[10px] bg-primary/20 text-primary rounded-full px-1.5 py-0.5">{t("active")}</span>}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("effectiveTheme", { theme: effective })}
          </p>

          {/* Color palette */}
          <div className="space-y-2 pt-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Accent Color</p>
            <div className="flex flex-wrap gap-2">
              {ACCENT_PALETTES.map((p) => {
                const active = palette === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPalette(p.key as AccentPalette)}
                    aria-pressed={active}
                    aria-label={p.label}
                    title={p.label}
                    className={cn(
                      "h-11 w-11 rounded-full border-2 transition-transform",
                      active ? "border-slate-900 dark:border-white scale-110" : "border-transparent hover:scale-105",
                    )}
                    style={{ backgroundColor: p.color }}
                  />
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Choosing a preset also clears any custom accent colour.
            </p>
          </div>

          {/* Custom colours */}
          <div className="space-y-4 border-t border-border pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Custom colours</p>
                <p className="text-xs text-muted-foreground">
                  Optional hex overrides. Leave blank or enter an invalid value to use the preset palette.
                </p>
              </div>
              {hasCustomColors && (
                <button
                  type="button"
                  onClick={resetCustomColors}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-primary hover:underline"
                >
                  <RotateCcw className="h-3 w-3" /> Reset all
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {(Object.keys(CUSTOM_COLOR_LABELS) as CustomColorKey[]).map((key) => (
                <CustomColorField
                  key={key}
                  colorKey={key}
                  value={customColors[key]}
                  onChange={(value) => setCustomColor(key, value)}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Sidebar customization */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <SettingsIcon className="w-4 h-4 text-primary" /> Sidebar Navigation
          </h2>
          <p className="text-sm text-muted-foreground">
            Show, hide and reorder sidebar navigation items. Essential items cannot be hidden.
          </p>
          <SidebarCustomizer config={sidebarConfig} onConfigChange={handleSidebarConfigChange} />
          {sidebarError && (
            <button
              type="button"
              onClick={retrySave}
              className="text-sm text-destructive hover:underline"
            >
              Retry saving sidebar settings
            </button>
          )}
          {sidebarSaving && (
            <p className="text-xs text-muted-foreground">Saving...</p>
          )}
        </section>

        {/* Notifications */}
        <NotificationPreferencesCard />

        {/* Install the PWA on the phone */}
        <InstallApp />

        {/* Contact & feedback */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" /> Contact & Feedback
          </h2>
          <p className="text-sm text-muted-foreground">
            Questions, feedback or reviews? Email us at{" "}
            <a href={SUPPORT_MAILTO} className="font-semibold text-primary hover:underline break-all">
              {SUPPORT_EMAIL}
            </a>
            . Tapping opens your email app with the address filled in.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={FEEDBACK_MAILTO}
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <MessageSquare className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Send feedback</p>
                  <p className="text-xs text-muted-foreground">Tell us what to improve</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
            <a
              href={REVIEW_MAILTO}
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <Star className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Share a review</p>
                  <p className="text-xs text-muted-foreground">Tell us about your experience</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </a>
          </div>
        </section>

        {/* App / display preferences */}
        <section className="glass-card rounded-3xl p-5 sm:p-8 space-y-6">
          <h2 className="font-bold text-base text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Info className="w-4 h-4 text-primary" /> {t("appInformation")}
          </h2>
          <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-xl">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">{t("versionLabel")} {APP_VERSION}</p>
              <p className="text-xs text-muted-foreground">{t("appName")} · {t("tagline")}</p>
            </div>
            <ReleaseNotes full />
          </div>
          {disclaimerDismissed && (
            <button
              type="button"
              onClick={() => { restoreSidebarDisclaimer(); setDisclaimerDismissed(false); }}
              className="flex items-center justify-between w-full p-4 bg-gray-50 dark:bg-gray-800 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors text-left"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{t("resetSidebarDisclaimer")}</p>
                <p className="text-xs text-muted-foreground">{t("disclaimerText")}</p>
              </div>
              <RotateCcw className="w-4 h-4 text-primary flex-shrink-0" />
            </button>
          )}
        </section>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={isPending}
            className="px-8 py-3 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-primary/20"
          >
            {isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {t("saveSettings")}
          </button>
        </div>
      </form>

      <div className="text-center text-xs text-muted-foreground pb-6">
        TalkEasy ·
      </div>
    </div>
  );
}
