import { useEffect, useId, useState, type ReactNode } from "react";
import { activateList, dropList, keepFocus, useCommands } from "../keyboard";
import { Panel } from "./Display";

export type Column<T> = {
  label: string;
  end?: boolean;
  wide?: boolean;
  cell: (row: T) => ReactNode;
};

export type RowAction<T> = {
  key: string;
  label: string | ((row: T) => string);
  run: (row: T) => void;
  when?: (row: T) => boolean;
};

type ListProps<T> = {
  title: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => number | string;
  actions?: RowAction<T>[];
  empty: string;
  foot?: ReactNode;
  start?: number | string;
  onSelect?: (row: T) => void;
};

function styleOf<T>(column: Column<T>): string | undefined {
  if (column.end) return "end";
  return column.wide ? "wide" : undefined;
}

export function List<T>({
  title,
  columns,
  rows,
  rowKey,
  actions = [],
  empty,
  foot,
  start,
  onSelect,
}: ListProps<T>) {
  const id = useId();
  const [chosen, setChosen] = useState({ key: start, index: 0 });

  const found = rows.findIndex((row) => rowKey(row) === chosen.key);
  const current = found >= 0 ? found : Math.max(0, Math.min(chosen.index, rows.length - 1));
  const selected = rows[current];

  const commands =
    selected === undefined
      ? []
      : actions
          .filter((action) => action.when?.(selected) ?? true)
          .map((action) => ({
            key: action.key,
            label: typeof action.label === "string" ? action.label : action.label(selected),
            run: () => action.run(selected),
          }));
  useCommands("row", commands, id);

  useEffect(() => keepFocus(id));
  useEffect(() => () => dropList(id), [id]);

  return (
    <Panel title={title} foot={foot} listId={id}>
      {rows.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <table role="grid" aria-label={title}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.label} className={styleOf(column)}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={rowKey(row)}
                data-row
                tabIndex={index === current ? 0 : -1}
                aria-selected={index === current}
                onFocus={() => {
                  setChosen({ key: rowKey(row), index });
                  activateList(id);
                  onSelect?.(row);
                }}
                onDoubleClick={() => commands.find((command) => command.key === "Enter")?.run()}
              >
                {columns.map((column) => (
                  <td key={column.label} className={styleOf(column)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
