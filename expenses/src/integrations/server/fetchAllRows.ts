type Page<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string; code?: string } | null;
}>;

const PAGE_SIZE = 1000;

/** PostgREST caps one response at 1000 rows, so read until a short page. */
export const fetchAllRows = async <T>(
  build: (from: number, to: number) => Page<T>
): Promise<{ data: T[]; error: { message: string; code?: string } | null }> => {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) return { data: all, error };
    all.push(...(data || []));
    if ((data || []).length < PAGE_SIZE) return { data: all, error: null };
  }
};
