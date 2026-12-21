import { redirect } from "next/navigation";

// Preserve bookmarks from the former inventory page.
export default async function Computers({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { search, sort, desc } = await searchParams;
  const params = new URLSearchParams();
  if (typeof search === "string" && search) params.set("search", search);
  if (sort === "os") params.set("sort", "OS");
  if (desc === "true") params.set("desc", "true");
  redirect(params.size ? `/dashboard?${params}` : "/dashboard");
}
