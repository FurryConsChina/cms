import { useQuery } from "@tanstack/react-query";
import { ApplicationApi } from "@/api/cms/application";
import useAuthStore from "@/stores/auth";
import { FALLBACK_APPLICATION_SCOPE_DEFINITIONS } from "@/types/application";

export function useApplicationScopes() {
  const userId = useAuthStore((state) => state.user?.id);

  const query = useQuery({
    queryKey: ["application-scopes"],
    queryFn: () => ApplicationApi.getScopes(),
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
  });

  return {
    ...query,
    scopes: query.data ?? FALLBACK_APPLICATION_SCOPE_DEFINITIONS,
  };
}
