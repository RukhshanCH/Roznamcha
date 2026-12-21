import { useEffect, useState } from "react";
import { useAtom } from "jotai";

import { sidebarCollapsedAtom } from "@/store/atoms";
import Sidebar from "./Sidebar";
import HeaderBar from "./HeaderBar";
import { useLocation } from "@/router";

import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import LoadingScreen from "../ui/LoadingScreen";

interface AppLayoutProps {
  children: React.ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useAtom(sidebarCollapsedAtom);
  const [loading, setLoading] = useState(true);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= 768,
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 768px)");
    const update = () => setIsMobile(mediaQuery.matches);
    update();
    mediaQuery.addEventListener("change", update);
    return () => mediaQuery.removeEventListener("change", update);
  }, []);

  // While the sidebar is open over the content on mobile, lock the
  // page scroll (the backdrop below dismisses it).
  useEffect(() => {
    const lock = isMobile && !collapsed;
    document.documentElement.classList.toggle("no-scroll", lock);
    document.body.classList.toggle("no-scroll", lock);
    return () => {
      document.documentElement.classList.remove("no-scroll");
      document.body.classList.remove("no-scroll");
    };
  }, [isMobile, collapsed]);

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <div className="app-layout">
      <Sidebar />
      {isMobile && !collapsed && (
        <div
          className="sidebar-backdrop visible"
          onClick={() => setCollapsed(true)}
          aria-hidden="true"
        />
      )}
      <Analytics />
      <SpeedInsights />

      <div className={`main-content ${collapsed ? "sidebar-collapsed" : ""}`}>
        <HeaderBar />
        <main className="content-area">
          {/* Keyed by route so every page eases in (item 60)
              instead of swapping instantly. */}
          <div className="page-enter" key={pathname}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}