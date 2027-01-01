import type { ReactNode } from "react";
import { navigate } from "../hooks";
import { useCommands } from "../keyboard";
import { HoldingsTab } from "./investments/Holdings";
import { IposTab } from "./investments/Ipos";
import { OptionsTab } from "./investments/Options";
import { SipsTab } from "./investments/Sips";

const tabs: { address: string; tab: string; label: string; content: ReactNode }[] = [
  { address: "investments", tab: "", label: "Stocks and funds", content: <HoldingsTab /> },
  { address: "investments/sips", tab: "sips", label: "SIPs", content: <SipsTab /> },
  { address: "investments/ipos", tab: "ipos", label: "IPOs", content: <IposTab /> },
  { address: "investments/options", tab: "options", label: "Options", content: <OptionsTab /> },
];

export function InvestmentsPage({ tab }: { tab: string }) {
  const current = Math.max(0, tabs.findIndex((candidate) => candidate.tab === tab));
  const turn = (step: number) => {
    const next = tabs[(current + step + tabs.length) % tabs.length];
    if (next) navigate(next.address);
  };
  useCommands("page", [
    { key: "[", label: "Previous tab", run: () => turn(-1) },
    { key: "]", label: "Next tab", run: () => turn(1) },
  ]);

  return (
    <>
      <nav className="tabs" aria-label="Investments">
        {tabs.map(({ address, label }, index) => (
          <a
            key={address}
            href={`#/${address}`}
            aria-current={index === current ? "page" : undefined}
            onMouseDown={(event) => event.preventDefault()}
          >
            {label}
          </a>
        ))}
      </nav>
      {tabs[current]?.content}
    </>
  );
}
