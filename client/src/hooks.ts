import { useEffect, useState, useSyncExternalStore } from "react";
import { api, messageOf } from "./api";

export type Loading<T> = { data?: T; error?: string };

let version = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function refresh() {
  version += 1;
  listeners.forEach((listener) => listener());
}

export function useApi<T>(path: string): Loading<T> {
  const current = useSyncExternalStore(subscribe, () => version);
  const [state, setState] = useState<Loading<T>>({});

  useEffect(() => {
    let active = true;
    api.get<T>(path).then(
      (data) => {
        if (active) setState({ data });
      },
      (error: unknown) => {
        if (active) setState((previous) => ({ ...previous, error: messageOf(error) }));
      },
    );
    return () => {
      active = false;
    };
  }, [path, current]);

  return state;
}

export function useHash(): string {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
    () => window.location.hash.replace(/^#\/?/, ""),
  );
}

export function useForm<T extends object>(initial: T) {
  const [values, setValues] = useState(initial);
  const set = <K extends keyof T>(key: K, value: T[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
  };
  return { values, set };
}
