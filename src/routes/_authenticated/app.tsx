import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/app")({
  staticData: { sitemap: false },
  component: () => <Outlet />,
});
