import { useEffect, useState, useSyncExternalStore } from "react";
import { api, messageOf } from "./api";
import { focusList } from "./keyboard";
import { createStore, say, useStore } from "./store";

export type Loading<T> = { data?: T; error?: string };

const version = createStore(0);

export function refresh() {
  version.set(version.get() + 1);
}

export function useApi<T>(path: string): Loading<T> {
  const current = useStore(version);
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

function readAddress(): string {
  return window.location.hash.replace(/^#\/?/, "");
}

export type Route = { path: string; tab: string; query: string };

export function useRoute(): Route {
  const address = useSyncExternalStore((listener) => {
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, readAddress);
  const [place = "", query = ""] = address.split("?");
  const [path = "", tab = ""] = place.split("/");
  return { path, tab, query };
}

export function navigate(address: string) {
  say("");
  if (readAddress() === address) {
    focusList();
    return;
  }
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  window.location.hash = `#/${address}`;
}

export function useForm<T extends object>(initial: T) {
  const [values, setValues] = useState(initial);
  const set = <K extends keyof T>(key: K, value: T[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
  };
  return { values, set };
}
