import { useUser } from "@/hooks/use-user";
import { useMoods } from "@/hooks/use-moods";
import { useHabits } from "@/hooks/use-habits";
import { useJournals } from "@/hooks/use-journals";
import { useEmotionalHistory } from "@/hooks/use-history";
import { useSleep } from "@/hooks/use-sleep";
import { useWater } from "@/hooks/use-water";
import {
  useUserPreferences,
  useUpdateUserPreferences,
  userPreferencesQueryKey,
} from "@/hooks/use-user-preferences";
import { parseDashboardLayout, isWidgetVisible, serializeDashboardLayout, DEFAULT_DASHBOARD_LAYOUT, type DashboardLayout } from "@shared/dashboard-layout";
import { format } from "date-fns";
import {
  Smile, MessageCircle, ArrowRight, Activity, Calendar, BookOpen,
  TrendingUp, Heart, HeartPulse, BookMarked, AlertCircle, Frown,
  Meh, Angry, Sun, Lightbulb, Moon, Droplet
} from "lucide-react";
import { Link } from "wouter";
import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/i18n/LanguageContext";
import { getThought } from "@shared/wellness-insights";
import { DashboardCustomizer } from "@/components/DashboardCustomizer";
import { useToast } from "@/hooks/use-toast";

// Pattern Engine
function usePatternInsights(moods: any[], habits: any[], journals: any[]) {
  return useMemo(() => {
    const insights: { text: string; icon: typeof TrendingUp; color: string }[] = [];
    if (!moods?.length) return insights;

    const neg = ["stressed", "anxious", "sad", "angry", "lonely"];
    const negMoods = moods.filter(m => neg.includes(m.mood?.toLowerCase()));
    const posMoods = moods.filter(m => ["happy"].includes(m.mood?.toLowerCase()));

    if (journals?.length >= 2 && posMoods.length > 0) {
      insights.push({
        text: "Writing journal entries appears to correlate with better mood days.",
        icon: BookOpen, color: "text-primary",
      });
    }

    const recentStress = moods.slice(0, 5).filter(m => m.mood === "stressed");
    if (recentStress.length >= 2) {
      insights.push({
        text: "You've been feeling stressed recently. Small breaks and deep breathing can help.",
        icon: AlertCircle, color: "text-orange-500",
      });
    }

    const allHabits: any[] = habits || [];
    const negDates = new Set(negMoods.map(m => m.date));
    const negDayHabits = allHabits.filter(h => negDates.has(h.date));
    const incompleteOnBadDays = negDayHabits.filter(h => !h.completed);
    if (negDayHabits.length > 0 && incompleteOnBadDays.length / negDayHabits.length > 0.5) {
      insights.push({
        text: "You tend to skip habits on emotionally difficult days. Try one small habit to start.",
        icon: Activity, color: "text-blue-500",
      });
    }

    const recent = moods.slice(0, 3);
    if (recent.length >= 3 && recent.every(m => ["happy", "neutral"].includes(m.mood?.toLowerCase()))) {
      insights.push({
        text: "You've had a positive emotional streak lately. Keep up the great work!",
        icon: Sun, color: "text-yellow-500",
      });
    }

    return insights.slice(0, 3);
  }, [moods, habits, journals]);
}

const MOOD_ICONS: Record<string, { icon: typeof Smile; color: string }> = {
  happy:    { icon: Smile,       color: "text-emerald-500" },
  sad:      { icon: Frown,       color: "text-blue-500" },
  stressed: { icon: AlertCircle, color: "text-orange-500" },
  anxious:  { icon: AlertCircle, color: "text-yellow-500" },
  angry:    { icon: Angry,       color: "text-red-500" },
  neutral:  { icon: Meh,         color: "text-slate-400" },
};

export default function Dashboard() {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const { data: moods = [], isLoading: moodsLoading, isError: moodsError } = useMoods();
  const { data: journals = [] } = useJournals();
  const { data: history = [] } = useEmotionalHistory();
  const queryClient = useQueryClient();
  const { data: prefs } = useUserPreferences(user?.id ?? null);
  const { mutate: updatePrefs } = useUpdateUserPreferences(user?.id ?? null);
  const updatePrefsRef = useRef(updatePrefs);
  updatePrefsRef.current = updatePrefs;
  const userIdRef = useRef<string | null>(user?.id ?? null);
  userIdRef.current = user?.id ?? null;
  const { toast } = useToast();
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const { data: habits = [] } = useHabits(todayStr);
  const { data: sleepEntries = [], isLoading: sleepLoading, isError: sleepError } = useSleep();
  const { data: waterEntries = [], isLoading: waterLoading, isError: waterError } = useWater();

  const todayMood = moods?.find((m: any) => m.date === todayStr);
  const completedHabits = habits?.filter((h: any) => h.completed).length ?? 0;
  const totalHabits = habits?.length ?? 0;
  const recentJournal = journals?.[0];
  const insights = usePatternInsights(moods, habits, journals);
  const recentHistory = history?.slice(0, 3) ?? [];

  const latestSleep = useMemo(() => {
    const entries = (sleepEntries as any[]) ?? [];
    return [...entries].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  }, [sleepEntries]);

  const todayWaterMl = useMemo(
    () =>
      ((waterEntries as any[]) ?? [])
        .filter((entry) => entry.date === todayStr)
        .reduce((sum, entry) => sum + Number(entry.amountMl || 0), 0),
    [waterEntries, todayStr],
  );

  const last30MoodSummary = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recent = ((moods as any[]) ?? []).filter((entry) => {
      const time = new Date(`${entry.date}T00:00:00`).getTime();
      return Number.isFinite(time) && time >= cutoff;
    });
    const counts = new Map<string, number>();
    for (const entry of recent) {
      const mood = String(entry.mood || "").toLowerCase();
      if (!mood) continue;
      counts.set(mood, (counts.get(mood) || 0) + 1);
    }
    const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    return { count: recent.length, topMood: top?.[0] ?? null, topCount: top?.[1] ?? 0 };
  }, [moods]);

  const greetingKey = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "goodMorning";
    if (hour < 18) return "goodAfternoon";
    return "goodEvening";
  };

  const MoodIcon = todayMood ? (MOOD_ICONS[todayMood.mood?.toLowerCase()]?.icon ?? Smile) : Smile;
  const moodColor = todayMood ? (MOOD_ICONS[todayMood.mood?.toLowerCase()]?.color ?? "text-primary") : "text-slate-300";

  // ─── Dashboard layout: local-first with debounced server save ────────────
  // The previous implementation derived the rendered layout directly from the
  // preferences query, so every toggle/move only appeared after a full server
  // round-trip, and rapid actions used a stale `layout` prop. The layout is now
  // local state (updated synchronously) and the shared preference cache is
  // updated optimistically. A debounced PUT persists the latest layout; the
  // preference hook serialises writes so saves cannot race each other.
  const serverLayout: DashboardLayout = useMemo(() => {
    if (prefs?.dashboardLayout) return parseDashboardLayout(prefs.dashboardLayout);
    return {
      ...DEFAULT_DASHBOARD_LAYOUT,
      widgets: [...DEFAULT_DASHBOARD_LAYOUT.widgets],
      hidden: [...DEFAULT_DASHBOARD_LAYOUT.hidden],
    };
  }, [prefs?.dashboardLayout]);

  const [layout, setLayout] = useState<DashboardLayout>(serverLayout);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [layoutError, setLayoutError] = useState(false);

  const latestLayoutRef = useRef<DashboardLayout | null>(null);
  const hasLocalLayoutEditsRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  // Account switch: discard the previous account's draft before the new
  // account's preferences arrive.
  useEffect(() => {
    const userId = user?.id ?? null;
    if (prevUserIdRef.current === userId) return;
    prevUserIdRef.current = userId;
    hasLocalLayoutEditsRef.current = false;
    latestLayoutRef.current = null;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setLayoutError(false);
    setLayoutSaving(false);
  }, [user?.id]);

  // Adopt server values only while the user has no unsaved local edit. If the
  // user edited before the first GET resolved, re-assert the optimistic value
  // in the shared cache so the late server response cannot overwrite it.
  useEffect(() => {
    if (!hasLocalLayoutEditsRef.current) {
      setLayout(serverLayout);
      return;
    }
    const desired = latestLayoutRef.current;
    if (!desired || !user?.id) return;
    const desiredJson = serializeDashboardLayout(desired);
    if (prefs?.dashboardLayout !== desiredJson) {
      queryClient.setQueryData(userPreferencesQueryKey(user.id), (old: any) => ({
        ...(old ?? {}),
        dashboardLayout: desiredJson,
      }));
    }
  }, [serverLayout, prefs?.dashboardLayout, user?.id, queryClient]);

  const saveLayout = useCallback(
    (layoutToSave: DashboardLayout) => {
      if (!userIdRef.current) return;
      setLayoutSaving(true);
      setLayoutError(false);
      updatePrefsRef.current(
        { dashboardLayout: serializeDashboardLayout(layoutToSave) },
        {
          onSuccess: () => {
            setLayoutSaving(false);
            setLayoutError(false);
            // Once the saved layout matches the latest local intent, stop
            // treating the local draft as authoritative so future preference
            // refetches (e.g. changes from another device) can be adopted.
            const latest = latestLayoutRef.current;
            if (
              !latest ||
              serializeDashboardLayout(latest) === serializeDashboardLayout(layoutToSave)
            ) {
              hasLocalLayoutEditsRef.current = false;
            }
          },
          onError: () => {
            setLayoutSaving(false);
            setLayoutError(true);
            toast({
              title: "Layout not saved",
              description:
                "Your layout is still applied on this device. Check your connection and retry.",
              variant: "destructive",
            });
          },
        },
      );
    },
    [toast],
  );

  const handleLayoutChange = useCallback(
    (newLayout: DashboardLayout) => {
      latestLayoutRef.current = newLayout;
      hasLocalLayoutEditsRef.current = true;
      setLayout(newLayout);
      setLayoutError(false);

      if (user?.id) {
        queryClient.setQueryData(userPreferencesQueryKey(user.id), (old: any) => ({
          ...(old ?? {}),
          dashboardLayout: serializeDashboardLayout(newLayout),
        }));
      }

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        const layoutToSave = latestLayoutRef.current;
        if (layoutToSave) saveLayout(layoutToSave);
      }, 400);
    },
    [user?.id, queryClient, saveLayout],
  );

  const retryLayoutSave = useCallback(() => {
    const toSave = latestLayoutRef.current ?? layout;
    saveLayout(toSave);
  }, [layout, saveLayout]);

  // Flush a pending debounce when leaving the dashboard so a quick edit made
  // just before navigation is not lost.
  useEffect(() => {
    return () => {
      if (!saveTimerRef.current) return;
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      const toSave = latestLayoutRef.current;
      if (toSave && userIdRef.current) {
        updatePrefsRef.current({
          dashboardLayout: serializeDashboardLayout(toSave),
        });
      }
    };
  }, []);

  // Widget renderers
  const renderWidget = (widgetId: string) => {
    switch (widgetId) {
      case "chat-cta":
        return (
          <div className="glass-card rounded-3xl p-6 bg-gradient-to-br from-primary to-primary/80 text-primary-foreground relative overflow-hidden group">
            <div className="relative z-10">
              <h2 className="text-2xl font-bold mb-1">{t("needSomeoneToTalk")}</h2>
              <p className="text-primary-foreground/80 mb-5 max-w-md text-sm leading-relaxed">
                Start a supportive conversation to reflect, organize your thoughts and receive practical wellness guidance.
              </p>
              <Link href="/chat" className="inline-flex items-center gap-2 bg-primary-foreground text-primary px-5 py-2.5 rounded-full font-bold hover:shadow-lg transition-all hover:gap-3 text-sm">
                {t("startConversation")} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <MessageCircle className="absolute right-[-20px] bottom-[-20px] w-40 h-40 text-primary-foreground/20 group-hover:scale-110 transition-transform duration-700" />
          </div>
        );
      case "today-mood":
        return (
          <div className="glass-card rounded-3xl p-6 flex flex-col justify-between hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base">{t("todaysMood")}</h3>
              <div className="w-9 h-9 rounded-full bg-rose-100 dark:bg-rose-900/20 flex items-center justify-center">
                <Heart className="w-4 h-4 text-rose-500" />
              </div>
            </div>
            {moodsLoading ? (
              <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
            ) : moodsError ? (
              <p role="alert" className="text-sm text-muted-foreground">{t("couldNotLoad")}</p>
            ) : todayMood ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <MoodIcon className={`w-6 h-6 ${moodColor}`} />
                  <p className="text-2xl font-display font-bold capitalize text-slate-800 dark:text-white">{todayMood.mood}</p>
                </div>
                {todayMood.notes && <p className="text-sm text-muted-foreground italic line-clamp-2">"{todayMood.notes}"</p>}
              </div>
            ) : (
              <div>
                <p className="text-muted-foreground text-sm mb-3">{t("dashNoMoodYet")}</p>
                <Link href="/mood-enhanced" className="text-primary font-semibold hover:underline flex items-center gap-1 text-sm">
                  {t("logNow")} <ArrowRight className="w-3 h-4" />
                </Link>
              </div>
            )}
          </div>
        );
      case "habit-progress":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-500" /> {t("dailyHabits")}
              </h3>
              <Link href="/habits" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            <div className="mb-4">
              <div className="flex justify-between text-sm mb-1.5">
                <span className="text-slate-500 text-xs">{t("progress")}</span>
                <span className="font-bold text-primary text-xs">{completedHabits} / {totalHabits} done</span>
              </div>
              <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary to-primary/70 transition-all duration-1000 ease-out rounded-full"
                  style={{ width: `${totalHabits > 0 ? (completedHabits / totalHabits) * 100 : 0}%` }}
                />
              </div>
            </div>
            <div className="space-y-2">
              {habits?.slice(0, 4).map((habit: any) => (
                <div key={habit.id} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${habit.completed ? "bg-primary border-primary" : "border-slate-300"}`}>
                    {habit.completed && <svg viewBox="0 0 14 14" fill="none" className="w-2.5 h-2.5"><path d="M3 7.5L5.5 10L11 4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                  </div>
                  <span className={`text-sm font-medium ${habit.completed ? "line-through text-slate-400" : "text-slate-700 dark:text-slate-200"}`}>{habit.type}</span>
                </div>
              ))}
              {totalHabits === 0 && (
                <div className="text-center py-4">
                  <p className="text-muted-foreground text-sm">{t("noHabitsToday")}</p>
                  <Link href="/habits" className="text-primary text-sm font-medium hover:underline">{t("addHabit")} →</Link>
                </div>
              )}
            </div>
          </div>
        );
      case "recent-journal":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-purple-500" /> {t("recentJournal")}
              </h3>
              <Link href="/journal" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            {recentJournal ? (
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-md capitalize">{recentJournal.type}</span>
                  <span className="text-xs text-muted-foreground">{format(new Date(recentJournal.createdAt), "MMM d")}</span>
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white mb-2">{recentJournal.title || "Journal Entry"}</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-4">{recentJournal.content}</p>
                {recentJournal.tags && (
                  <div className="flex gap-1.5 mt-3 flex-wrap">
                    {recentJournal.tags.split(",").filter(Boolean).map((tag: string, i: number) => (
                      <span key={i} className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md">#{tag.trim()}</span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <BookMarked className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-muted-foreground text-sm mb-3">{t("dashNoJournalYet")}</p>
                <Link href="/journal" className="text-primary font-semibold text-sm hover:underline flex items-center gap-1">
                  {t("writeFirstEntry")} <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        );
      case "daily-thought":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 border-amber-200 dark:border-amber-800">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2 text-amber-800 dark:text-amber-200">
                <Lightbulb className="w-4 h-4 text-amber-600" /> Today's Thought
              </h3>
              <Sun className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex-1 flex items-center justify-center text-center py-4">
              <p className="text-sm text-amber-900 dark:text-amber-100 leading-relaxed italic">
                "{getThought({ mood: todayMood?.mood, stressLevel: undefined })}"
              </p>
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-300 text-center mt-2">
              Daily wellbeing reflection
            </p>
          </div>
        );
      case "pattern-insights":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-500" /> {t("patternInsights")}
              </h3>
              <Link href="/history" className="text-xs text-primary font-medium hover:underline">{t("dashFullTimeline")}</Link>
            </div>
            {insights.length > 0 ? (
              <div className="space-y-3">
                {insights.map((ins, i) => {
                  const Icon = ins.icon;
                  return (
                    <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                      <Icon className={`w-5 h-5 flex-shrink-0 mt-0.5 ${ins.color}`} />
                      <p className="text-sm text-slate-700 dark:text-slate-200">{ins.text}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6">
                <TrendingUp className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{t("dashLogToSeeInsights")}</p>
              </div>
            )}
          </div>
        );
      case "quick-actions":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <h3 className="font-bold text-base mb-4 flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-500" /> {t("quickActions")}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { href: "/mood-enhanced", icon: Smile, label: t("moodTracker"), bg: "bg-emerald-50 dark:bg-emerald-900/20", col: "text-emerald-600" },
                { href: "/journal", icon: BookOpen, label: t("journal"), bg: "bg-purple-50 dark:bg-purple-900/20", col: "text-purple-600" },
                { href: "/help", icon: HeartPulse, label: t("findHelp"), bg: "bg-rose-50 dark:bg-rose-900/20", col: "text-rose-600" },
                { href: "/chat", icon: MessageCircle, label: t("supportChat"), bg: "bg-primary/10", col: "text-primary" },
              ].map(a => {
                const Icon = a.icon;
                return (
                  <Link key={a.href} href={a.href} className={`${a.bg} rounded-2xl p-4 flex flex-col items-center gap-2 hover:shadow-md transition-all hover:-translate-y-0.5 text-center`}>
                    <Icon className={`w-6 h-6 ${a.col}`} />
                    <span className={`text-sm font-semibold ${a.col}`}>{a.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      case "recent-timeline":
        return recentHistory.length > 0 ? (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" /> {t("recentActivity")}
              </h3>
              <Link href="/history" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            <div className="space-y-3">
              {recentHistory.map((item: any) => {
                const typeLabel = item.type === "mood" ? t("moodTracker") : item.type === "journal" ? t("journal") : t("supportChat");
                const dotColor = item.type === "mood" ? "bg-emerald-500" : item.type === "journal" ? "bg-primary" : "bg-blue-500";
                return (
                  <div key={`${item.type}-${item.id}`} className="flex items-start gap-3">
                    <div className={`w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0 ${dotColor}`} />
                    <div>
                      <span className="text-xs text-muted-foreground">{typeLabel} · {format(new Date(item.date), "MMM d, h:mm a")}</span>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 capitalize">{item.value}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null;
      case "sleep-summary":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Moon className="w-4 h-4 text-indigo-500" /> {t("navSleepTracker")}
              </h3>
              <Link href="/sleep" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            {sleepLoading ? (
              <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
            ) : sleepError ? (
              <p role="alert" className="text-sm text-muted-foreground">{t("couldNotLoad")}</p>
            ) : latestSleep ? (
              <div>
                <p className="text-3xl font-display font-bold text-slate-900 dark:text-white">
                  {Number(latestSleep.totalSleep || 0).toFixed(1)}
                  <span className="text-base font-medium text-muted-foreground ml-1">h</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {format(new Date(`${latestSleep.date}T00:00:00`), "MMM d")}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noDataYet")}</p>
            )}
          </div>
        );
      case "water-summary": {
        const targetMl = 2500;
        const pct = Math.min(100, Math.round((todayWaterMl / targetMl) * 100));
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Droplet className="w-4 h-4 text-blue-500" /> {t("navWaterIntake")}
              </h3>
              <Link href="/water" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            {waterLoading ? (
              <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
            ) : waterError ? (
              <p role="alert" className="text-sm text-muted-foreground">{t("couldNotLoad")}</p>
            ) : (
              <>
                <p className="text-3xl font-display font-bold text-slate-900 dark:text-white">
                  {(todayWaterMl / 1000).toFixed(1)}
                  <span className="text-base font-medium text-muted-foreground ml-1">L</span>
                </p>
                <div
                  className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t("navWaterIntake")}
                >
                  <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-muted-foreground mt-2">{pct}% · {t("today")}</p>
              </>
            )}
          </div>
        );
      }
      case "mood-trend-30":
        return (
          <div className="glass-card rounded-3xl p-6 hover-lift">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" /> {t("moodTracker")} · {t("trend30")}
              </h3>
              <Link href="/trends-30" className="text-xs text-primary font-medium hover:underline">{t("viewAll")}</Link>
            </div>
            {moodsLoading ? (
              <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
            ) : moodsError ? (
              <p role="alert" className="text-sm text-muted-foreground">{t("couldNotLoad")}</p>
            ) : last30MoodSummary.count > 0 ? (
              <div>
                <p className="text-3xl font-display font-bold text-slate-900 dark:text-white">
                  {last30MoodSummary.count}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {last30MoodSummary.topMood
                    ? `${last30MoodSummary.topMood} · ${last30MoodSummary.topCount}×`
                    : t("noDataYet")}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noDataYet")}</p>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-6xl mx-auto">
      {/* Header */}
      <header className="flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-display text-slate-900 dark:text-white">
            {t(greetingKey())}, <span className="text-primary">{user?.firstName || user?.username || "Friend"}</span>
          </h1>
          <p className="text-muted-foreground mt-1 text-base">{t("wellnessOverview")}</p>
        </div>
        <div className="hidden md:flex items-center gap-2 bg-white dark:bg-slate-800 px-4 py-2 rounded-full shadow-sm border border-border text-sm font-medium">
          <Calendar className="w-4 h-4 text-primary" />
          {format(new Date(), "EEEE, MMMM do")}
        </div>
      </header>

      {/* Customize button */}
      <div className="flex items-center justify-end gap-3">
        {layoutSaving && (
          <span className="text-xs text-muted-foreground">Saving layout…</span>
        )}
        {layoutError && (
          <button
            type="button"
            onClick={retryLayoutSave}
            className="text-xs font-medium text-destructive hover:underline"
          >
            Retry saving layout
          </button>
        )}
        <DashboardCustomizer layout={layout} onLayoutChange={handleLayoutChange} />
      </div>

      {/* Widgets in user's preferred order */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {layout.widgets.map((widgetId) => {
          if (!isWidgetVisible(layout, widgetId)) return null;
          const isWide = widgetId === "chat-cta" || widgetId === "recent-timeline";
          return (
            <div key={widgetId} className={isWide ? "md:col-span-2" : ""} data-testid={`dashboard-widget-${widgetId}`}>
              {renderWidget(widgetId)}
            </div>
          );
        })}
      </div>

      {/* Disclaimer */}
      <p className="text-xs text-center text-muted-foreground pb-4">
        {t("disclaimerText")}
      </p>
    </div>
  );
}