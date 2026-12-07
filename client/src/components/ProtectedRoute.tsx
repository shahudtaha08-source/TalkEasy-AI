import { lazy, Suspense } from "react";
import { useUser } from "@/hooks/use-user";
import { useLocation } from "wouter";
import { Loader2, Leaf } from "lucide-react";
import { isDemoMode } from "@/lib/demo-data";

// Both fallbacks are only needed when the visitor is not signed in, so they are
// split out of the initial bundle instead of being pulled in by every route.
const Landing = lazy(() => import("@/pages/Landing"));
const SetupProfile = lazy(() => import("@/pages/SetupProfile"));

function AuthLoading() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center text-primary-foreground shadow-xl">
        <Leaf className="w-7 h-7" />
      </div>
      <Loader2 className="w-7 h-7 animate-spin text-primary" />
      <p className="text-muted-foreground text-sm">Loading TalkEasy…</p>
    </div>
  );
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { data: user, isLoading } = useUser();
  const [location] = useLocation();

  // Demo mode bypasses auth entirely
  if (isDemoMode()) {
    return <>{children}</>;
  }

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return (
      <Suspense fallback={<AuthLoading />}>
        <Landing />
      </Suspense>
    );
  }

  if (!user.ageGroup || !user.preferredLanguage) {
    return (
      <Suspense fallback={<AuthLoading />}>
        <SetupProfile />
      </Suspense>
    );
  }

  return <>{children}</>;
}
