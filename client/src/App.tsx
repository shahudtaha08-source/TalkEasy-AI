import { lazy, Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageProvider } from "@/i18n/LanguageContext";

// ─── Shell (eager) ───────────────────────────────────────────────────────────
// Only the pieces needed to paint the first screen are imported statically.
// Every page below is split into its own chunk and fetched on first visit, so
// the initial download no longer carries ~50 routes' worth of code.
import { Layout } from "@/components/Layout";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ThemeInitializer } from "@/hooks/use-theme";
import NotFound from "@/pages/not-found";

// ─── Pages (route-level code splitting) ──────────────────────────────────────
const Landing = lazy(() => import("@/pages/Landing"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Chatbot = lazy(() => import("@/pages/Chatbot"));
const MoodTracker = lazy(() => import("@/pages/MoodTracker"));
const MoodTrackerEnhanced = lazy(() => import("@/pages/MoodTrackerEnhanced"));
const ExerciseTracker = lazy(() => import("@/pages/ExerciseTracker"));
const HabitTracker = lazy(() => import("@/pages/HabitTracker"));
const SleepTracker = lazy(() => import("@/pages/SleepTracker"));
const Statistics = lazy(() => import("@/pages/Statistics"));
const EmotionalHistory = lazy(() => import("@/pages/EmotionalHistory"));
const FindHelp = lazy(() => import("@/pages/FindHelp"));
const Journal = lazy(() => import("@/pages/Journal"));
const Resources = lazy(() => import("@/pages/Resources"));
const ResourceDetail = lazy(() => import("@/pages/ResourceDetail"));
const Settings = lazy(() => import("@/pages/Settings"));
const WaterIntake = lazy(() => import("@/pages/WaterIntake"));
const StressTracker = lazy(() => import("@/pages/StressTracker"));
const HealthDashboard = lazy(() => import("@/pages/HealthDashboard"));
const Insights = lazy(() => import("@/pages/Insights"));
const Trends30Days = lazy(() => import("@/pages/Trends30Days"));
const Trends90Days = lazy(() => import("@/pages/Trends90Days"));
const ReportLibrary = lazy(() => import("@/pages/ReportLibrary"));
const PrivacyPolicy = lazy(() => import("@/pages/PrivacyPolicy"));
const TermsConditions = lazy(() => import("@/pages/TermsConditions"));
const CookiePolicy = lazy(() => import("@/pages/CookiePolicy"));
const CookiePreferences = lazy(() => import("@/pages/CookiePreferences"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const PersonalGoals = lazy(() => import("@/pages/PersonalGoals"));
const WellnessDNA = lazy(() => import("@/pages/WellnessDNA"));
const SafetyPlan = lazy(() => import("@/pages/SafetyPlan"));
const PersonalWellnessPlan = lazy(() => import("@/pages/PersonalWellnessPlan"));
const PatternExplorer = lazy(() => import("@/pages/PatternExplorer"));
const ReflectionPrompts = lazy(() => import("@/pages/ReflectionPrompts"));
const WellnessJourney = lazy(() => import("@/pages/WellnessJourney"));
const SinceLastCheckin = lazy(() => import("@/pages/SinceLastCheckin"));
const LifeTimeline = lazy(() => import("@/pages/LifeTimeline"));
const WhyToday = lazy(() => import("@/pages/WhyToday"));
const FocusMode = lazy(() => import("@/pages/FocusMode"));
const ThenVsNow = lazy(() => import("@/pages/ThenVsNow"));
const TalkEasyLab = lazy(() => import("@/pages/TalkEasyLab"));

/**
 * Lightweight placeholder shown only while a route chunk downloads. It keeps
 * the Layout (sidebar, header) mounted so navigation never flashes the whole
 * shell on a slow connection.
 */
function RouteFallback({ fullscreen = false }: { fullscreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex w-full flex-1 items-center justify-center py-16 ${fullscreen ? "min-h-screen" : ""}`}
    >
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function Page({ children, fullscreen = false }: { children: ReactNode; fullscreen?: boolean }) {
  return <Suspense fallback={<RouteFallback fullscreen={fullscreen} />}>{children}</Suspense>;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <Page fullscreen>
          <Landing />
        </Page>
      </Route>

      <Route path="/dashboard">
        <ProtectedRoute>
          <Layout><Page><Dashboard /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/chat">
        <ProtectedRoute>
          <Layout><Page><Chatbot /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/journal">
        <ProtectedRoute>
          <Layout><Page><Journal /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/mood">
        <ProtectedRoute>
          <Layout><Page><MoodTracker /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/mood-enhanced">
        <ProtectedRoute>
          <Layout><Page><MoodTrackerEnhanced /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/habits">
        <ProtectedRoute>
          <Layout><Page><HabitTracker /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/sleep">
        <ProtectedRoute>
          <Layout><Page><SleepTracker /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/water">
        <ProtectedRoute>
          <Layout><Page><WaterIntake /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/stress">
        <ProtectedRoute>
          <Layout><Page><StressTracker /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/exercise">
        <ProtectedRoute>
          <Layout><Page><ExerciseTracker /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/health">
        <ProtectedRoute>
          <Layout><Page><HealthDashboard /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/insights/wellness">
        <ProtectedRoute>
          <Layout><Page><Insights source="wellness" /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/insights/wearable">
        <ProtectedRoute>
          <Layout><Page><Insights source="wearable" /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/trends-30">
        <ProtectedRoute>
          <Layout><Page><Trends30Days /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/trends-90">
        <ProtectedRoute>
          <Layout><Page><Trends90Days /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/reports">
        <ProtectedRoute>
          <Layout><Page><ReportLibrary /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/statistics">
        <ProtectedRoute>
          <Layout><Page><Statistics /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/history">
        <ProtectedRoute>
          <Layout><Page><EmotionalHistory /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/help">
        <ProtectedRoute>
          <Layout><Page><FindHelp /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/resources">
        <ProtectedRoute>
          <Layout><Page><Resources /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/resources/:slug">
        <ProtectedRoute>
          <Layout><Page><ResourceDetail /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/settings">
        <ProtectedRoute>
          <Layout><Page><Settings /></Page></Layout>
        </ProtectedRoute>
      </Route>

      {/* Legal Pages */}
      <Route path="/privacy-policy">
        <Layout><Page><PrivacyPolicy /></Page></Layout>
      </Route>

      <Route path="/terms">
        <Layout><Page><TermsConditions /></Page></Layout>
      </Route>

      <Route path="/cookie-policy">
        <Layout><Page><CookiePolicy /></Page></Layout>
      </Route>

      <Route path="/cookie-preferences">
        <Layout><Page><CookiePreferences /></Page></Layout>
      </Route>

      {/* Auth Pages */}
      <Route path="/forgot-password">
        <Page fullscreen><ForgotPassword /></Page>
      </Route>

      <Route path="/reset-password">
        <Page fullscreen><ResetPassword /></Page>
      </Route>

      <Route path="/goals">
        <ProtectedRoute>
          <Layout><Page><PersonalGoals /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/wellness-journey">
        <ProtectedRoute>
          <Layout><Page><WellnessJourney /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/reflections">
        <ProtectedRoute>
          <Layout><Page><ReflectionPrompts /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/pattern-explorer">
        <ProtectedRoute>
          <Layout><Page><PatternExplorer /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/wellness-plan">
        <ProtectedRoute>
          <Layout><Page><PersonalWellnessPlan /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/safety-plan">
        <ProtectedRoute>
          <Layout><Page><SafetyPlan /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/wellness-dna">
        <ProtectedRoute>
          <Layout><Page><WellnessDNA /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/then-vs-now">
        <ProtectedRoute>
          <Layout><Page><ThenVsNow /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/focus-mode">
        <ProtectedRoute>
          <Layout><Page><FocusMode /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/why-today">
        <ProtectedRoute>
          <Layout><Page><WhyToday /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/life-timeline">
        <ProtectedRoute>
          <Layout><Page><LifeTimeline /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/since-last-checkin">
        <ProtectedRoute>
          <Layout><Page><SinceLastCheckin /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route path="/lab">
        <ProtectedRoute>
          <Layout><Page><TalkEasyLab /></Page></Layout>
        </ProtectedRoute>
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <TooltipProvider>
          <Toaster />
          <ThemeInitializer />
          <Router />
        </TooltipProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

export default App;
