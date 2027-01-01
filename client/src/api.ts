import type { Environment } from "./types";

const base = "http://127.0.0.1:8080/api";
const environmentHeader = "X-Fin-Env";

type Method = "GET" | "POST" | "PUT" | "DELETE";

let environment: Environment | undefined;
let onEnvironmentChange: () => void = () => {};

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== "GET" && environment) {
    headers[environmentHeader] = environment;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check that it's running.");
  }

  const current = response.headers.get(environmentHeader);
  if (environment && current && current !== environment) {
    onEnvironmentChange();
    throw new Error("The server is now using a different database. Reload this page.");
  }
  if (response.status === 204) {
    return undefined as T;
  }

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error ?? `The server answered with status ${response.status}.`);
  }
  return result as T;
}

export async function connect(changed: () => void): Promise<Environment> {
  onEnvironmentChange = changed;
  const health = await request<{ environment: Environment }>("GET", "/health");
  environment = health.environment;
  return health.environment;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: (path: string, body: unknown = {}) => request<void>("POST", path, body),
  put: (path: string, body: unknown) => request<void>("PUT", path, body),
  remove: (path: string) => request<void>("DELETE", path),
};

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
