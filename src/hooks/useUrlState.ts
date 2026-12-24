import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Page state kept in the address: the tab, a filter, a table page. A link out of the
 * page leaves this address in the history, so the browser's Back returns to the same tab, filter and
 * page. A value equal to its default is left out of the address; every change is a `replace`, so
 * choosing a filter does not add a history step. Other params in the address are untouched.
 *
 * `defaults` must be a constant (module level), keyed by param name.
 */
export function useUrlState<K extends string>(
  defaults: Readonly<Record<K, string>>,
): [Record<K, string>, (patch: Partial<Record<K, string>>) => void] {
  const [params, setParams] = useSearchParams();

  const values = useMemo(() => {
    const out = {} as Record<K, string>;
    for (const key of Object.keys(defaults) as K[]) out[key] = params.get(key) ?? defaults[key];
    return out;
  }, [params, defaults]);

  const update = useCallback(
    (patch: Partial<Record<K, string>>) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const key of Object.keys(patch) as K[]) {
            const value = patch[key];
            if (value === undefined || value === defaults[key]) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams, defaults],
  );

  return [values, update];
}

/** A 1-based table page from the address: anything that is not a whole number from 1 is page 1. */
export function pageFromUrl(value: string): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}
