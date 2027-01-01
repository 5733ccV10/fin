import { useEffect, useState } from "react";
import { api } from "../../api";
import { SelectField, SuggestField } from "../../components/Fields";
import { formatNumber } from "../../format";
import { useApi } from "../../hooks";
import type { Instrument, InstrumentKind, Listing } from "../../types";

const typedPrices = "typed";

export function readListing(code: string): string | null {
  return code === "" || code === typedPrices ? null : code;
}

function useListings(kind: InstrumentKind, text: string): Listing[] | undefined {
  const query = text.trim();
  const [found, setFound] = useState<{ query: string; items: Listing[] }>();

  useEffect(() => {
    let active = true;
    const show = (items: Listing[]) => {
      if (active) setFound({ query, items });
    };
    const timer = setTimeout(() => {
      const search = new URLSearchParams({ kind, text: query });
      api.get<Listing[]>(`/listings?${search}`).then(show, () => show([]));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, query]);

  return found?.query === query ? found.items : undefined;
}

export function ListingField({
  kind,
  text,
  value,
  optional = false,
  onChange,
}: {
  kind: InstrumentKind;
  text: string;
  value: string;
  optional?: boolean;
  onChange: (code: string) => void;
}) {
  const listings = useListings(kind, text);
  const nothing = listings?.length === 0;
  const choices = [
    ...(listings ?? []).map((listing) => ({
      value: listing.code,
      label: `${listing.name}, ₹${formatNumber(listing.price)}`,
    })),
    { value: typedPrices, label: "None, I'll type prices myself" },
  ];
  const offered = listings !== undefined && choices.some((choice) => choice.value === value);
  const skipped = nothing && optional;

  return (
    <SelectField
      label="Daily price"
      hint={
        nothing
          ? "Nothing matches. Try fewer words or the NSE symbol."
          : "Its price then updates by itself every day."
      }
      value={offered ? value : skipped ? typedPrices : ""}
      choices={choices}
      placeholder={skipped ? undefined : listings ? "Choose one" : "Searching…"}
      onChange={onChange}
    />
  );
}

export function InstrumentFields({
  kind,
  name,
  code,
  onName,
  onCode,
}: {
  kind: InstrumentKind;
  name: string;
  code: string;
  onName: (name: string) => void;
  onCode: (code: string) => void;
}) {
  const instruments = useApi<Instrument[]>("/instruments");
  const known = (instruments.data ?? []).filter((instrument) => instrument.kind === kind);
  const wanted = name.trim().toLowerCase();
  const used = known.find((instrument) => instrument.name.toLowerCase() === wanted);

  return (
    <>
      <SuggestField
        label={kind === "mutual_fund" ? "Fund" : "Stock"}
        hint="Pick one you've used before, or type a new name."
        value={name}
        suggestions={known.map((instrument) => instrument.name)}
        onChange={(next) => {
          onName(next);
          onCode("");
        }}
      />
      {used && (
        <p className="hint">
          {used.code
            ? `Daily price: ${used.listingName ?? used.code}`
            : "No daily price. To match one, press M on it in Stocks and funds."}
        </p>
      )}
      {!used && wanted !== "" && instruments.data && (
        <ListingField kind={kind} text={name} value={code} optional onChange={onCode} />
      )}
    </>
  );
}
