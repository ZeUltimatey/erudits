import { constants } from "../constants";
import { localization } from "../localization";

export interface Result<T = any> {
  ok: boolean;
  /** 0 when the server could not be reached. */
  status: number;
  data: T;
  /** What to tell the person, in Latvian. Empty when all went well. */
  error: string;
}

const byStatus = (status: number) => {
  if (status === 0) return "Nav savienojuma ar serveri. Pārbaudi internetu un mēģini vēlreiz.";
  if (status === 401) return "Tava sesija ir beigusies. Ienāc vēlreiz.";
  if (status === 403) return "Tev nav tiesību to darīt.";
  if (status === 404) return "Tas vairs nav atrodams.";
  if (status === 413) return "Fails ir par lielu.";
  if (status === 429) return "Pārāk daudz mēģinājumu. Pagaidi minūti un mēģini vēlreiz.";
  if (status >= 500) return "Serverī radās kļūda. Mēģini vēlreiz pēc brīža.";
  return "Neizdevās. Mēģini vēlreiz.";
};

/** The server's own explanation if it is in Latvian or has a translation, otherwise a plain one. */
export const errorText = (status: number, data: any): string => {
  const { en, lv } = localization;
  const said = [data?.message, data?.error, ...Object.values(data?.errors ?? {}).flat()];
  for (const text of said) {
    if (typeof text !== "string") continue;
    const key = (Object.keys(en.errors) as (keyof typeof en.errors)[]).find((k) => en.errors[k] === text);
    if (key) return lv.errors[key];
    if (status < 500 && /[āčēģīķļņšūž]/i.test(text)) return text;
  }
  return byStatus(status);
};

/** Calls the API. Never throws: a lost connection, a timeout or a broken reply is an ordinary result. */
export const call = async <T = any>(
  path: string,
  { method = "GET", body, headers = {}, timeoutMs = 15_000 }: {
    method?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number;
  } = {}
): Promise<Result<T>> => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetch(`${constants.baseApiUrl}/${path}`, {
      method,
      signal: abort.signal,
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let data: any = {};
    let readable = true;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      readable = false; // For example the "being fixed" page while the server is down.
    }
    const ok = response.ok && readable;
    const status = response.ok && !readable ? 502 : response.status;
    return { ok, status, data, error: ok ? "" : errorText(status, data) };
  } catch {
    return { ok: false, status: 0, data: {} as T, error: byStatus(0) };
  } finally {
    clearTimeout(timer);
  }
};

/** The same, signed in as the host. */
export const hostCall = <T = any>(path: string, method = "GET", body?: unknown) =>
  call<T>(path, {
    method, body,
    headers: { Authorization: `Bearer ${localStorage.getItem(constants.localStorage.TOKEN)}` },
  });

/** Reads saved JSON; damaged or blocked storage counts as empty. */
export const readStored = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
