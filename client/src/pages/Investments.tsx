import { PageHeader } from "../components/Display";
import { HoldingsTab } from "./investments/Holdings";
import { IposTab } from "./investments/Ipos";
import { OptionsTab } from "./investments/Options";
import { SipsTab } from "./investments/Sips";

const tabs = [
  { path: "", label: "Stocks and funds" },
  { path: "sips", label: "SIPs" },
  { path: "ipos", label: "IPOs" },
  { path: "options", label: "Options" },
];

function Tab({ tab }: { tab: string }) {
  switch (tab) {
    case "sips":
      return <SipsTab />;
    case "ipos":
      return <IposTab />;
    case "options":
      return <OptionsTab />;
    default:
      return <HoldingsTab />;
  }
}

export function InvestmentsPage({ tab }: { tab: string }) {
  return (
    <>
      <PageHeader title="Investments" />
      <nav className="tabs" aria-label="Investments">
        {tabs.map(({ path, label }) => (
          <a
            key={path}
            href={path ? `#/investments/${path}` : "#/investments"}
            aria-current={path === tab ? "page" : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <Tab tab={tab} />
    </>
  );
}
