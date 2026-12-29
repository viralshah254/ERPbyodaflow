import * as React from "react";

/** A searched, paged list from the server. Late answers to earlier questions are ignored. */
export function useServerList<T>(load: (query: { search: string; page: number; pageSize: number }) => Promise<T>) {
  const [typed, setTyped] = React.useState("");
  const [query, setQuery] = React.useState({ search: "", page: 1, pageSize: 50 });
  const [data, setData] = React.useState<T | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const asked = React.useRef(0);

  React.useEffect(() => {
    const timer = setTimeout(() => setQuery((old) => (old.search === typed.trim() ? old : { ...old, search: typed.trim(), page: 1 })), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const reload = React.useCallback(async () => {
    const id = ++asked.current;
    setLoading(true);
    try {
      const next = await load(query);
      if (id !== asked.current) return;
      setData(next);
      setError("");
    } catch (e) {
      if (id === asked.current) setError((e as Error).message);
    } finally {
      if (id === asked.current) setLoading(false);
    }
  }, [load, query]);
  React.useEffect(() => void reload(), [reload]);

  return {
    data, setData, loading, error, reload, typed, setTyped, query,
    setPage: (page: number) => setQuery((old) => ({ ...old, page })),
    setPageSize: (pageSize: number) => setQuery((old) => ({ ...old, pageSize, page: 1 })),
    firstPage: () => setQuery((old) => ({ ...old, page: 1 })),
  };
}
