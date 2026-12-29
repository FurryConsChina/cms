import { useQuery } from "@tanstack/react-query";
import { AdminApplicationApi, type AdminApplicationListQuery } from "@/api/cms/admin/application";
import useAuthStore from "@/stores/auth";
import { isAdmin } from "@/utils/permissions";

export function useAdminApplicationsList({
  current,
  pageSize,
  search,
  userId: filterUserId,
  status,
  scope,
}: AdminApplicationListQuery) {
  const currentUserId = useAuthStore((state) => state.user?.id);
  const admin = useAuthStore((state) => isAdmin(state.user?.role));

  return useQuery({
    queryKey: [
      "application-list",
      "all",
      currentUserId,
      current,
      pageSize,
      search ?? "",
      filterUserId ?? "",
      status ?? "",
      scope ?? "",
    ],
    queryFn: () =>
      AdminApplicationApi.getApplicationList({
        current,
        pageSize,
        search: search || undefined,
        userId: filterUserId || undefined,
        status: status || undefined,
        scope: scope || undefined,
      }),
    enabled: !!currentUserId && admin,
  });
}
