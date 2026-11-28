import Axios from "@/api";
import type { List, PageQuery } from "@/types/request";
import type { AdminUser, UserRole, UserStatusFilter } from "@/types/user";

export type AdminUserListQuery = PageQuery & {
  search?: string;
  role?: UserRole;
  status?: UserStatusFilter;
};

export type BatchApproveUsersResult = {
  success: boolean;
  approvedCount: number;
};

export type BatchUpdateUserStatusResult = {
  success: boolean;
  updatedCount: number;
  disabled: boolean;
  revokedSessions?: number;
};

export type BatchRevokeUserTokensResult = {
  success: boolean;
  revokedCount: number;
};

export class AdminUserApi {
  static async list(params: AdminUserListQuery) {
    const res = await Axios.get<List<AdminUser>>("/cms/admin/user", { params });
    return res.data;
  }

  static async batchApprove(body: { userIds: string[] }) {
    const res = await Axios.post<BatchApproveUsersResult>("/cms/admin/user/batch-approve", body);
    return res.data;
  }

  static async batchStatus(body: { userIds: string[]; disabled: boolean }) {
    const res = await Axios.post<BatchUpdateUserStatusResult>("/cms/admin/user/batch-status", body);
    return res.data;
  }

  static async batchRevokeTokens(body: { userIds: string[] }) {
    const res = await Axios.post<BatchRevokeUserTokensResult>(
      "/cms/admin/user/batch-revoke-tokens",
      body,
    );
    return res.data;
  }

  static async updateRole(id: string, body: { role: UserRole }) {
    const res = await Axios.patch<AdminUser>(`/cms/admin/user/${id}/role`, body);
    return res.data;
  }
}
