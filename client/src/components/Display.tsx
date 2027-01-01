import type { ReactNode } from "react";
import { formatSignedMoney } from "../format";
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
      {from.data === undefined && !from.error && <p className="muted">Loading…</p>}
    </>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      <div className="actions">{children}</div>
    </header>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <div className="section-header">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Table({ headings, children }: { headings: Heading[]; children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading.label} className={heading.numeric ? "number" : undefined}>
                <span className={heading.hidden ? "visually-hidden" : undefined}>{heading.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export type Heading = { label: string; numeric?: boolean; hidden?: boolean };

export const actionsHeading: Heading = { label: "Actions", hidden: true };

export function Gain({ paise }: { paise: number }) {
  const tone = paise > 0 ? "gain" : paise < 0 ? "loss" : undefined;
  return <span className={tone}>{formatSignedMoney(paise)}</span>;
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
}
