import { useEffect, useId } from "react";
import { createStore, useStore } from "./store";

export type Command = { key: string; label: string; run: () => void; hidden?: boolean };

const ranks = { app: 0, page: 1, row: 2 };

type Rank = keyof typeof ranks;

const layers = new Map<string, { rank: Rank; commands: Command[] }>();
const changes = createStore(0);
let activeList = "";

const steps: Record<string, number> = {
  ArrowDown: 1,
  ArrowUp: -1,
  j: 1,
  k: -1,
  PageDown: 10,
  PageUp: -10,
  Home: -Infinity,
  End: Infinity,
};

function announce() {
  changes.set(changes.get() + 1);
}

function activeCommands(): Command[] {
  const found = new Map<string, Command>();
  [...layers]
    .filter(([id, layer]) => layer.rank !== "row" || id === activeList)
    .sort(([, a], [, b]) => ranks[b.rank] - ranks[a.rank])
    .flatMap(([, layer]) => layer.commands)
    .forEach((command) => {
      if (!found.has(command.key)) found.set(command.key, command);
    });
  return [...found.values()];
}

export function useCommands(rank: Rank, commands: Command[], listId?: string) {
  const ownId = useId();
  const id = listId ?? ownId;
  useEffect(() => {
    layers.set(id, { rank, commands });
    announce();
    return () => {
      layers.delete(id);
      announce();
    };
  });
}

export function useVisibleCommands(): Command[] {
  useStore(changes);
  return activeCommands().filter((command) => !command.hidden);
}

export function activateList(id: string) {
  if (activeList === id) return;
  activeList = id;
  announce();
}

export function dropList(id: string) {
  if (activeList === id) activateList("");
}

function filledLists(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("[data-list]")].filter((list) =>
    list.querySelector("tr[data-row]"),
  );
}

export function focusList(id?: string): boolean {
  const lists = filledLists();
  const wanted = lists.find((list) => list.dataset.list === (id ?? activeList));
  const list = wanted ?? (id ? undefined : lists[0]);
  const row = list?.querySelector<HTMLElement>('tr[tabindex="0"]');
  row?.focus();
  return Boolean(row);
}

export function keepFocus(id: string) {
  const focused = document.activeElement;
  if (focused && focused !== document.body) {
    const list = focused.closest<HTMLElement>("[data-list]");
    if (list?.dataset.list === id) activateList(id);
    return;
  }
  if (activeList && activeList !== id) return;
  if (!focusList(id)) focusList();
}

function moveRow(step: number): boolean {
  const list = filledLists().find((candidate) => candidate.dataset.list === activeList);
  if (!list || !list.contains(document.activeElement)) return focusList();
  const rows = [...list.querySelectorAll<HTMLElement>("tr[data-row]")];
  const current = rows.findIndex((row) => row.tabIndex === 0);
  const next = Math.max(0, Math.min(current + step, rows.length - 1));
  rows[next]?.focus();
  return true;
}

function moveList(step: number): boolean {
  const lists = filledLists();
  const current = lists.findIndex((list) => list.dataset.list === activeList);
  if (current < 0) return focusList();
  const next = lists[(current + step + lists.length) % lists.length];
  return focusList(next?.dataset.list);
}

export function tabNumber(event: Pick<KeyboardEvent, "altKey" | "ctrlKey" | "code">): number {
  if (!event.altKey || event.ctrlKey) return 0;
  return Number(/^Digit([1-9])$/.exec(event.code)?.[1] ?? 0);
}

export function handleKey(event: KeyboardEvent) {
  const tab = tabNumber(event);
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || (event.altKey && !tab)) return;
  if (document.querySelector("dialog[open]")) return;
  const target = event.target instanceof HTMLElement ? event.target : undefined;
  if (target?.matches("input, select, textarea")) return;

  const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const key = tab ? `Alt+${tab}` : pressed;
  if (key === "Enter" && (event.repeat || target?.closest("a, button"))) return;

  const step = steps[key];
  if (step !== undefined) {
    if (moveRow(step)) event.preventDefault();
    return;
  }
  if (key === "ArrowLeft" || key === "ArrowRight") {
    if (moveList(key === "ArrowRight" ? 1 : -1)) event.preventDefault();
    return;
  }

  const wanted = key === "x" ? "Delete" : key;
  const command = activeCommands().find((candidate) => candidate.key === wanted);
  if (!command) return;
  event.preventDefault();
  command.run();
}
