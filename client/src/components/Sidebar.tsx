import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Home,
  Activity,
  MessageCircle,
  Smile,
  CheckCircle,
  PieChart,
  History,
  Settings,
  LogOut,
  HeartPulse,
  BookOpen,
  Book,
  Globe,
  Moon,
  Droplet,
  TrendingUp,
  FileText,
  Search,
  X,
  Brain,
  Target,
  Compass,
  Sparkles,
  Shield,
  LineChart,
  Zap,
  FlaskConical,
  CalendarClock,
  BookOpenCheck,
  Clock,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
} from "lucide-react";
import { useUser } from "@/hooks/use-user";
import { useSidebarConfig } from "@/hooks/use-sidebar-config";
import { isDemoMode, disableDemoMode } from "@/lib/demo-data";
import { parseSidebarConfig, isSidebarItemVisible, serializeSidebarConfig, SIDEBAR_ITEM_IDS, type SidebarConfig, type SidebarItemId } from "@shared/sidebar-config";
import { queryClient } from "@/lib/queryClient";
import { TalkEasyLogo } from "./TalkEasyLogo";
import { GlobalSearch } from "./GlobalSearch";
import { useTranslation } from "@/i18n/LanguageContext";
import { LanguageCode } from "@/i18n/translations";
import { useIsMobile, useIsDrawer } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  isSidebarDisclaimerDismissed,
  setSidebarDisclaimerDismissed,
  SIDEBAR_DISCLAIMER_RESET_EVENT,
} from "@/lib/sidebar-disclaimer";
import {
  isCategoryExpanded as isCategoryExpandedState,
  toggleCategoryExpansion,
} from "@/lib/sidebar-expand";

const LANGUAGES: LanguageCode[] = [
  "English", "Hindi", "Urdu", "Marathi", "Tamil", 
  "Telugu", "Malayalam", "Kannada", "Bengali", "Gujarati"
];

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
}

interface NavCategory {
  /** Stable id used for expand/collapse state (independent of language). */
  id: string;
  label: string;
  items: NavItem[];
  /** Rendered as a parent item with an expandable submenu. */
  expandable?: boolean;
}

function getNavCategories(t: (key: any) => string): NavCategory[] {
  return [
    {
      id: "trackers",
      label: t("navTrackers"),
      expandable: true,
      items: [
        { href: "/mood-enhanced", label: t("moodTracker"), icon: Smile },
        { href: "/sleep", label: t("navSleepTracker"), icon: Moon },
        { href: "/water", label: t("navWaterIntake"), icon: Droplet },
        { href: "/stress", label: t("navStressTracker"), icon: Brain },
        { href: "/exercise", label: t("navExercise"), icon: Activity },
        { href: "/habits", label: t("habits"), icon: CheckCircle },
      ],
    },
    {
      id: "wellness",
      label: t("navWellness"),
      items: [
        { href: "/journal", label: t("journal"), icon: BookOpen },
        { href: "/insights/wellness", label: t("navWellnessInsights"), icon: Brain },
        { href: "/insights/wearable", label: t("navWearableInsights"), icon: HeartPulse },
        { href: "/statistics", label: t("statistics"), icon: PieChart },
        { href: "/history", label: t("emotionalHistory"), icon: History },
      ],
    },
    {
      id: "growth",
      label: t("navGrowth"),
      items: [
        { href: "/goals", label: t("navPersonalGoals"), icon: Target },
        { href: "/wellness-journey", label: t("navWellnessJourney"), icon: Compass },
        { href: "/reflections", label: t("navReflections"), icon: BookOpenCheck },
        { href: "/wellness-plan", label: t("navWellnessPlan"), icon: FileText },
        { href: "/safety-plan", label: t("navSafetyPlan"), icon: Shield },
      ],
    },
    {
      id: "insights",
      label: t("navInsightsGroup"),
      items: [
        { href: "/trends-30", label: t("navTrends30"), icon: TrendingUp },
        { href: "/trends-90", label: t("navTrends90"), icon: TrendingUp },
        { href: "/reports", label: t("navReports"), icon: FileText },
        { href: "/pattern-explorer", label: t("navPatternExplorer"), icon: Sparkles },
        { href: "/wellness-dna", label: t("navWellnessDna"), icon: LineChart },
        { href: "/then-vs-now", label: t("navThenVsNow"), icon: Clock },
        { href: "/why-today", label: t("navWhyToday"), icon: CalendarClock },
        { href: "/life-timeline", label: t("navLifeTimeline"), icon: History },
        { href: "/since-last-checkin", label: t("navSinceLastCheckin"), icon: Clock },
        { href: "/lab", label: t("navLab"), icon: FlaskConical },
      ],
    },
    {
      id: "support",
      label: t("navSupport"),
      items: [
        { href: "/chat", label: t("supportChat"), icon: MessageCircle },
        { href: "/resources", label: t("resources"), icon: Book },
        { href: "/help", label: t("findHelp"), icon: HeartPulse },
      ],
    },
    {
      id: "app",
      label: t("navApp"),
      items: [
        { href: "/settings", label: t("settings"), icon: Settings },
      ],
    },
  ];
}

interface SidebarProps {
  /** Mobile only: whether the slide-in drawer is open. */
  mobileOpen?: boolean;
  /** Mobile only: close the drawer (backdrop, close button, Escape, navigation). */
  onCloseMobile?: () => void;
  /** Desktop only: whether the rail is collapsed to icon-only width. */
  collapsed?: boolean;
  /** Desktop only: toggle the collapsed rail. */
  onToggleCollapse?: () => void;
}

export function Sidebar({
  mobileOpen = false,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const [location] = useLocation();
  const { data: user } = useUser();
  const { t, language, setLanguage, isRTL } = useTranslation();

  const { config: sidebarConfig } = useSidebarConfig();
  const isMobile = useIsMobile();
  const isDrawer = useIsDrawer();
  const inDemo = isDemoMode();
  const sidebarRef = useRef<HTMLElement>(null);
  const [disclaimerDismissed, setDisclaimerDismissed] = useState(() => isSidebarDisclaimerDismissed());
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const isRouteActive = useCallback(
    (href: string, exact = false) => {
      const path = (location.split("?")[0] || "/").replace(/\/+$/, "") || "/";
      return path === href || (!exact && path.startsWith(`${href}/`));
    },
    [location],
  );

  // Keep the sidebar in sync when Settings restores the disclaimer.
  useEffect(() => {
    const sync = () => setDisclaimerDismissed(isSidebarDisclaimerDismissed());
    window.addEventListener(SIDEBAR_DISCLAIMER_RESET_EVENT, sync);
    return () => window.removeEventListener(SIDEBAR_DISCLAIMER_RESET_EVENT, sync);
  }, []);

  // Move focus into the drawer when it opens. Escape closing is handled by
  // Layout (state owner) so there is a single close path with focus restore.
  useEffect(() => {
    if (!mobileOpen || !isDrawer) return;
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 60);
    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [mobileOpen, isDrawer]);

  // Keep keyboard focus inside the modal drawer while it is open.
  useEffect(() => {
    if (!mobileOpen || !isDrawer) return;
    const container = sidebarRef.current;
    if (!container) return;

    const getFocusable = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => {
        if (element.hasAttribute("disabled") || element.getAttribute("aria-hidden") === "true") {
          return false;
        }
        return element.getClientRects().length > 0;
      });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    container.addEventListener("keydown", onKeyDown);
    const focusable = getFocusable();
    if (focusable.length === 0) container.focus();

    return () => {
      container.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, isDrawer]);

  const dismissDisclaimer = () => {
    setDisclaimerDismissed(true);
    setSidebarDisclaimerDismissed(true);
  };

  // Any navigation closes the mobile drawer.
  const handleNavigate = useCallback(() => {
    // Dismiss the mobile/tablet drawer on any route navigation. Guard on drawer
    // mode (not open state) so desktop clicks never trigger drawer-close/focus.
    if (isDrawer) onCloseMobile?.();
  }, [isDrawer, onCloseMobile]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {
      // fallback
    }
    queryClient.clear();
    window.location.href = "/";
  };

  // A closed drawer below the desktop breakpoint must not be reachable by
  // keyboard or assistive technology. Desktop keeps the sidebar visible.
  const hiddenOnDrawer = isDrawer && !mobileOpen;
  const inertProps: any = hiddenOnDrawer ? { inert: "" } : {};

  // The navigation tree only changes when the language or the saved item
  // config changes. Rebuilding the category objects, filtering and sorting
  // ~30 links on every render (route change, drawer toggle, save state) was
  // pure repeated work, so it is memoised here.
  const navCategories = useMemo(() => getNavCategories(t), [t]);
  const visibleNavCategories = useMemo(
    () =>
      navCategories.map((category) => ({
        ...category,
        items: category.items
          .filter((item) => isSidebarItemVisible(sidebarConfig, item.href as SidebarItemId))
          .sort((a, b) => {
            const orderA = sidebarConfig.order.indexOf(a.href as SidebarItemId);
            const orderB = sidebarConfig.order.indexOf(b.href as SidebarItemId);
            return (orderA === -1 ? 999 : orderA) - (orderB === -1 ? 999 : orderB);
          }),
      })),
    [navCategories, sidebarConfig],
  );

  const dashboardItem = useMemo<NavItem>(
    () => ({ href: "/dashboard", label: t("navDashboard"), icon: Home }),
    [t],
  );
  const dashboardVisible = isSidebarItemVisible(sidebarConfig, "/dashboard");

  // Every category is independently collapsible. The default is open, and an
  // explicit collapse is honoured even while one of that category's routes is
  // active. Previously the Trackers parent refused to close on a tracker route,
  // and clicking it on the collapsed rail expanded the whole sidebar instead of
  // toggling the submenu. The pure transition lives in sidebar-expand.ts so it
  // is covered by runtime state tests.
  const isCategoryExpanded = useCallback(
    (categoryId: string) => isCategoryExpandedState(expandedGroups, categoryId),
    [expandedGroups],
  );
  const toggleCategory = useCallback((categoryId: string) => {
    setExpandedGroups((previous) => toggleCategoryExpansion(previous, categoryId));
  }, []);

  const CollapseIcon = collapsed
    ? (isRTL ? ChevronsLeft : ChevronsRight)
    : (isRTL ? ChevronsRight : ChevronsLeft);
  const tooltipSide = isRTL ? "left" : "right";

  const renderNavLink = (item: NavItem, active: boolean) => {
    const link = (
      <Link
        href={item.href}
        onClick={handleNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-h-[44px]",
          collapsed && "lg:justify-center lg:px-2",
          active
            ? "bg-primary/10 text-primary font-semibold"
            : "text-muted-foreground hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-foreground",
        )}
      >
        <item.icon
          className={cn(
            "w-5 h-5 flex-shrink-0",
            active && "text-primary",
          )}
          aria-hidden="true"
        />
        <span
          className={cn(
            "truncate",
            collapsed && "lg:hidden",
          )}
        >
          {item.label}
        </span>
      </Link>
    );

    if (collapsed && !isMobile) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>{link}</TooltipTrigger>
          <TooltipContent side={tooltipSide}>{item.label}</TooltipContent>
        </Tooltip>
      );
    }
    return link;
  };

  return (
    <>
      {/* Backdrop (drawer only) */}
      {mobileOpen && isDrawer && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        ref={sidebarRef}
        id="app-sidebar"
        tabIndex={-1}
        aria-label={t("primaryNavigation")}
        role={isDrawer && mobileOpen ? "dialog" : undefined}
        aria-modal={isDrawer && mobileOpen ? true : undefined}
        aria-hidden={hiddenOnDrawer || undefined}
        {...inertProps}
        className={cn(
          "app-sidebar-safe-top fixed top-0 z-50 h-app-viewport w-64 bg-card border-border flex flex-col shadow-lg shadow-primary/5",
          "transition-[transform,width,visibility] duration-300 ease-out",
          isRTL ? "right-0 border-l" : "left-0 border-r",
          collapsed ? "lg:w-20" : "lg:w-64",
          mobileOpen
            ? "visible translate-x-0"
            : cn("invisible pointer-events-none", isRTL ? "translate-x-full" : "-translate-x-full"),
          "lg:visible lg:pointer-events-auto lg:translate-x-0",
        )}
      >
        <GlobalSearch />

        {/* Brand Header */}
        <div
          className={cn(
            "p-4 lg:p-6 flex items-center justify-between gap-2",
            collapsed && "lg:justify-center lg:px-3",
          )}
        >
          <Link href="/dashboard" onClick={handleNavigate} className="cursor-pointer flex items-center min-w-0">
            {/* Full lockup — always on mobile, hidden on a collapsed desktop rail */}
            <TalkEasyLogo size={34} className={cn(collapsed && "lg:hidden")} />
            {/* Icon-only mark — only on a collapsed desktop rail */}
            <TalkEasyLogo size={34} showText={false} className={cn("hidden", collapsed && "lg:inline-flex")} />
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseMobile}
            aria-label={t("closeMenu")}
            className="lg:hidden inline-flex items-center justify-center h-11 w-11 -mr-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Global Search trigger */}
        <div className="px-4 pb-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("talkeasy:global-search-toggle"))}
            aria-label={t("searchPlaceholder")}
            title={`${t("search")} (Ctrl + K)`}
            className={cn(
              "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-200 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              collapsed && "lg:justify-center lg:px-2",
            )}
          >
            <Search className="w-5 h-5 text-primary flex-shrink-0" />
            <span className={cn("flex-1 text-left font-semibold", collapsed && "lg:hidden")}>{t("search")}</span>
            <kbd className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400", collapsed && "lg:hidden")}>
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Language Selector Dropdown */}
        <div className={cn("px-4 pb-2", collapsed && "lg:hidden")}>
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700">
            <Globe className="w-4 h-4 text-primary flex-shrink-0" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent w-full outline-none cursor-pointer font-semibold"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l} className="bg-card text-foreground">
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Desktop collapse control */}
        <div className="px-4 pb-2 hidden lg:block">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            className={cn(
              "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              collapsed && "justify-center px-2",
            )}
          >
            <CollapseIcon className="w-5 h-5 flex-shrink-0 text-primary" aria-hidden="true" />
            <span className={cn(collapsed && "hidden")}>{t("collapseSidebar")}</span>
          </button>
        </div>

        {/* Navigation Items */}
        <nav aria-label={t("primaryNavigation")} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {/* Dashboard is a direct destination, not a category header. Tapping
              the visible Dashboard label always navigates to /dashboard. */}
          {dashboardVisible && (
            <div className="mb-4" data-testid="sidebar-dashboard">
              {renderNavLink(dashboardItem, isRouteActive("/dashboard", true))}
            </div>
          )}

          {visibleNavCategories.map((category) => {
            if (category.items.length === 0) return null;

            const categoryActive = category.items.some((item) => isRouteActive(item.href));
            const submenuId =
              category.id === "trackers"
                ? "sidebar-trackers-submenu"
                : `sidebar-${category.id}-submenu`;
            const isExpanded = isCategoryExpanded(category.id);
            // A collapsed desktop rail has no room for labels. Static category
            // headers disappear entirely; the Trackers parent stays as an
            // icon-only toggle so its submenu can be shown or hidden without
            // expanding the whole rail.
            const iconOnlyRail = collapsed && !isDrawer;

            if (iconOnlyRail && !category.expandable) {
              return (
                <section key={category.id} className="mb-4 space-y-1">
                  {category.items.map((item) => (
                    <div key={item.href}>{renderNavLink(item, isRouteActive(item.href))}</div>
                  ))}
                </section>
              );
            }

            return (
              <section key={category.id} className="mb-4">
                <button
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  aria-expanded={isExpanded}
                  aria-controls={submenuId}
                  aria-label={category.label}
                  className={cn(
                    "w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-h-[44px]",
                    iconOnlyRail && "lg:justify-center lg:px-2",
                    !category.expandable &&
                      "text-[10px] font-bold tracking-wider uppercase text-muted-foreground",
                    categoryActive
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-foreground",
                  )}
                >
                  {category.expandable && (
                    <Activity
                      className={cn("w-5 h-5 flex-shrink-0", categoryActive && "text-primary")}
                      aria-hidden="true"
                    />
                  )}
                  <span className={cn("flex-1 text-left truncate", iconOnlyRail && "lg:hidden")}>
                    {category.label}
                  </span>
                  <ChevronDown
                    className={cn(
                      "w-4 h-4 flex-shrink-0 transition-transform duration-200",
                      iconOnlyRail && "lg:hidden",
                      isExpanded ? "rotate-0" : "-rotate-90",
                    )}
                    aria-hidden="true"
                  />
                </button>
                {isExpanded && (
                  <div
                    id={submenuId}
                    className={cn(
                      "mt-1 space-y-1",
                      category.expandable && !iconOnlyRail && "ml-4 border-l border-border/60 pl-2",
                      !category.expandable && "pl-2",
                    )}
                  >
                    {category.items.map((item) => (
                      <div key={item.href}>
                        {renderNavLink(item, isRouteActive(item.href))}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </nav>

        {/* Disclaimer (informational only — dismissible, never a safety alert) */}
        {!disclaimerDismissed && (
          <div className={cn("px-4 py-2.5 text-[10px] text-muted-foreground leading-tight border-t border-border/50 flex items-start gap-2", collapsed && "lg:hidden")}>
            <span className="flex-1">{t("disclaimerText")}</span>
            <button
              type="button"
              onClick={dismissDisclaimer}
              aria-label={t("dismissDisclaimer")}
              title={t("dismissDisclaimer")}
              className="flex-shrink-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {inDemo && (
          <div className={cn("mx-4 mb-2 bg-amber-100 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 rounded-xl px-3 py-2 flex items-center gap-2", collapsed && "lg:justify-center lg:px-2")}>
            <FlaskConical className="w-4 h-4 text-amber-600 flex-shrink-0" aria-hidden="true" />
            <div className={cn("flex-1 overflow-hidden", collapsed && "lg:hidden")}>
              <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{t("demoMode")}</p>
            </div>
          </div>
        )}

        {/* User Footer & Logout */}
        <div className="pb-safe-footer shrink-0 border-t border-border/50 px-4 pt-4">
          <div className={cn("flex items-center gap-3 px-3 py-2 mb-2", collapsed && "lg:justify-center lg:px-0")}>
            {user?.profileImageUrl ? (
              <img src={user.profileImageUrl} alt="Profile" className="w-8 h-8 rounded-full flex-shrink-0" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-primary font-bold text-sm flex-shrink-0">
                {user?.firstName?.[0] || user?.username?.[0] || user?.email?.[0] || (inDemo ? "D" : "U")}
              </div>
            )}
            <div className={cn("flex-1 overflow-hidden", collapsed && "lg:hidden")}>
              <p className="text-sm font-medium text-foreground truncate">{user?.firstName || user?.username || (inDemo ? "Demo User" : "User")}</p>
            </div>
          </div>
          {inDemo ? (
            <button
              onClick={() => { disableDemoMode(); queryClient.clear(); window.location.href = "/"; }}
              className={cn("w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-muted-foreground hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-900/20 transition-colors", collapsed && "lg:justify-center lg:px-2")}
            >
              <FlaskConical className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
              <span className={cn(collapsed && "lg:hidden")}>{t("exitDemo")}</span>
            </button>
          ) : (
            <button
              onClick={handleLogout}
              className={cn("w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400 transition-colors", collapsed && "lg:justify-center lg:px-2")}
            >
              <LogOut className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
              <span className={cn(collapsed && "lg:hidden")}>{t("logout")}</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}