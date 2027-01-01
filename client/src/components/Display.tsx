import type { ReactNode } from "react";
import { formatSignedAmount } from "../format";
import type { Loading } from "../hooks";

export function Loaded<T>({
  from,
  children,
}: {
  from: Loading<T>;
  children: (data: T) => ReactNode;
}) {
  return (
    <>
      {from.error && (
        <p className="error" role="alert">
          {from.error}
        </p>
      )}
      {from.data !== undefined && children(from.data)}
      {from.data === undefined && !from.error && <p className="hint">Loading…</p>}
    </>
  );
}

export function Panel({
  title,
  foot,
  listId,
  children,
}: {
  title: string;
  foot?: ReactNode;
  listId?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel" data-list={listId}>
      <h2>{title}</h2>
      <div className="well">{children}</div>
      {foot && <p className="foot">{foot}</p>}
    </section>
  );
}

export function Gain({ paise }: { paise: number }) {
  const tone = paise > 0 ? "gain" : paise < 0 ? "loss" : undefined;
  return <span className={tone}>{formatSignedAmount(paise)}</span>;
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
}

export function Note({ text }: { text: string }) {
  return (
    <span className="note" title={text}>
      {text}
    </span>
  );
}
