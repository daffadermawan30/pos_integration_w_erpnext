import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { AppShell } from "./components/AppShell";
import { getAuthToken, getStoredUser } from "./lib/auth";
import { LoginPage } from "./pages/LoginPage";
import { PosPage } from "./pages/PosPage";
import { RestockPage } from "./pages/RestockPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TransactionsPage } from "./pages/TransactionsPage";

function requireAuth() {
  const token = getAuthToken();
  const user = getStoredUser();
  if (!token || !user) {
    throw redirect({ to: "/login" });
  }
  return user;
}

function requireSysAdmin() {
  const user = requireAuth();
  if (user.role !== "sys_admin") {
    throw redirect({ to: "/pos" });
  }
}

const rootRoute = createRootRoute({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    const token = getAuthToken();
    throw redirect({ to: token ? "/pos" : "/login" });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  beforeLoad: () => {
    if (getAuthToken() && getStoredUser()) {
      throw redirect({ to: "/pos" });
    }
  },
  component: LoginPage,
});

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pos",
  beforeLoad: () => {
    requireAuth();
  },
  component: PosPage,
});

const transactionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/transactions",
  beforeLoad: () => {
    requireAuth();
  },
  component: TransactionsPage,
});

const restockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/restock",
  beforeLoad: () => {
    requireSysAdmin();
  },
  component: RestockPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  beforeLoad: () => {
    requireSysAdmin();
  },
  component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  posRoute,
  transactionsRoute,
  restockRoute,
  settingsRoute,
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
