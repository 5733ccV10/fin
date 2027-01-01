import type { Tab } from "../components/Tabs";
import { HoldingsTab } from "./investments/Holdings";
import { IposTab } from "./investments/Ipos";
import { OptionsTab } from "./investments/Options";
import { SipsTab } from "./investments/Sips";

export const investmentTabs: Tab[] = [
  { address: "investments", label: "Stocks and funds", draw: () => <HoldingsTab /> },
  { address: "investments/sips", label: "SIPs", draw: () => <SipsTab /> },
  { address: "investments/ipos", label: "IPOs", draw: () => <IposTab /> },
  { address: "investments/options", label: "Options", draw: () => <OptionsTab /> },
];
