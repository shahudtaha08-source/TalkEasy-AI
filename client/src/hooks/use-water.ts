import { useQuery } from "@tanstack/react-query";
import { isDemoMode } from "@/lib/demo-data";

export function useWater() {
  return useQuery({
    queryKey: ["/api/water-entries"],
    queryFn: async () => {
      // Demo mode has no server session, so avoid a guaranteed 401 and let the
      // caller render its empty state.
      if (isDemoMode()) return [];
      const res = await fetch("/api/water-entries", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch water entries");
      return await res.json();
    },
  });
}
