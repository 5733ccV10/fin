import type { ReactNode } from "react";
import { navigate, type Route } from "../hooks";
import { useCommands } from "../keyboard";

export type Tab = { address: string; label: string; draw: (route: Route) => ReactNode };

export function Tabs({ label, tabs, current }: { label: string; tabs: Tab[]; current: Tab }) {
  const shown = tabs.length > 1 ? tabs : [];
  useCommands(
    "page",
    shown.map((tab, index) => ({
      key: `Alt+${index + 1}`,
      label: tab.label,
      hidden: true,
      run: () => navigate(tab.address),
    })),
  );

  if (shown.length === 0) return null;
  return (
    <nav className="tabs" aria-label={label}>
      {shown.map((tab) => (
        <a
          key={tab.address}
          href={`#/${tab.address}`}
          aria-current={tab === current ? "page" : undefined}
          onMouseDown={(event) => event.preventDefault()}
        >
          {tab.label}
        </a>
      ))}
      <small>Alt+1 to Alt+{shown.length} to switch</small>
    </nav>
  );
}
