import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  Bot,
  Brain,
  FlaskConical,
  LayoutDashboard,
  Leaf,
  LineChart,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Sprout,
  TrendingUp,
  Trophy,
  UserRound,
  Wifi,
  X,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { apiGet } from "../lib/api";

const NAV_GROUPS = [
  {
    label: "Garden",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/plants", label: "My Plants", icon: Sprout },
      { to: "/sensors", label: "Live Monitoring", icon: Wifi },
      { to: "/analytics", label: "Analytics", icon: LineChart },
      { to: "/growth", label: "Growth History", icon: TrendingUp },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { to: "/health", label: "Plant Health", icon: ShieldCheck },
      { to: "/alerts", label: "Alerts", icon: Bell },
      { to: "/assistant", label: "AI Plant Assistant", icon: Bot },
    ],
  },
  {
    label: "Progress",
    items: [
      { to: "/achievements", label: "Achievements", icon: Trophy },
      { to: "/profile", label: "Profile", icon: UserRound },
      { to: "/settings", label: "Settings", icon: Settings },
      { to: "/setup", label: "IoT Device Setup", icon: FlaskConical },
    ],
  },
];

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-3 border-b border-border px-5 py-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Leaf className="h-5 w-5" />
      </span>
      <span>
        <span className="block font-heading text-lg leading-tight">PlantCare XP</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Growth intelligence
        </span>
      </span>
    </Link>
  );
}

function NavGroups({ openAlerts, onNavigate }) {
  return (
    <div className="space-y-6">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {group.label}
          </p>
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="flex-1">{item.label}</span>
                  {item.to === "/health" && openAlerts > 0 ? (
                    <span className="rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground">
                      {openAlerts}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openAlerts, setOpenAlerts] = useState(0);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const alerts = await apiGet("/api/alerts?open_only=true&limit=200");
        if (!cancelled) setOpenAlerts(Array.isArray(alerts) ? alerts.length : 0);
      } catch {
        // The badge is optional; the page itself reports connection errors.
      }
    };
    load();
    const timer = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Gardener";
  const initial = displayName.slice(0, 1).toUpperCase();

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  function submitSearch(event) {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/plants?q=${encodeURIComponent(value)}` : "/plants");
  }

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-sidebar lg:flex">
        <Brand />
        <div className="pc-scroll flex-1 overflow-y-auto px-3 py-4">
          <NavGroups openAlerts={openAlerts} />
        </div>
        <div className="border-t border-border px-4 py-4">
          <p className="truncate text-sm font-medium">{displayName}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {drawerOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar shadow-xl">
            <div className="flex items-center justify-between border-b border-border pr-3">
              <div className="flex-1">
                <Brand />
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-md p-1.5 hover:bg-accent"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="pc-scroll flex-1 overflow-y-auto px-3 py-4">
              <NavGroups openAlerts={openAlerts} onNavigate={() => setDrawerOpen(false)} />
            </div>
            <div className="border-t border-border px-4 py-4">
              <p className="truncate text-sm font-medium">{displayName}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-accent lg:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <form onSubmit={submitSearch} className="relative hidden max-w-md flex-1 sm:block">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your plants"
              className="h-9 w-full rounded-full border border-input bg-card px-4 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </form>
          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/health"
              className="relative rounded-full p-2 hover:bg-accent"
              aria-label="Open plant health alerts"
            >
              <Bell className="h-5 w-5" />
              {openAlerts > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                  {openAlerts}
                </span>
              ) : null}
            </Link>
            <Link
              to="/plants"
              className="hidden rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 sm:inline-flex"
            >
              Log care
            </Link>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
              title={displayName}
            >
              {initial}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}