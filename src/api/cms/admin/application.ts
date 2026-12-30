import Axios from "@/api";
import type { InferZodType } from "@/types/common";
import type { List, PageQuery } from "@/types/request";
import type { Application, ApplicationScope, ApplicationStatusFilter } from "@/types/application";
import { EditApplicationApiBody } from "../application";

export type AdminApplicationListQuery = PageQuery & {
  search?: string;
  userId?: string;
  status?: ApplicationStatusFilter;
  scope?: ApplicationScope;
};

export type BatchUpdateApplicationStatusResult = {
  success: boolean;
  updatedCount: number;
  disabled: boolean;
};

export type BatchDeleteApplicationsResult = {
  success: boolean;
  deletedCount: number;
};

export type BatchRevokeApplicationTokensResult = {
  success: boolean;
  revokedCount: number;
};

export class AdminApplicationApi {
  static async getApplicationList(params: AdminApplicationListQuery) {
    const res = await Axios.get<List<Application>>("/cms/admin/application", { params });
    return res.data;
  }

  static async getApplicationDetail(id: string) {
    const res = await Axios.get<Application>(`/cms/admin/application/${id}`);
    return res.data;
  }

  static async createApplication(application: InferZodType<typeof EditApplicationApiBody>) {
    const res = await Axios.post<Application>("/cms/admin/application", application);
    return res.data;
  }

  static async updateApplication(
    id: string,
    application: InferZodType<typeof EditApplicationApiBody>,
  ) {
    const res = await Axios.post<Application>(`/cms/admin/application/${id}`, application);
    return res.data;
  }

  static async updateScopes(applicationId: string, scopes: ApplicationScope[]) {
    const res = await Axios.patch<Application>(`/cms/admin/application/${applicationId}/scopes`, {
      scopes,
    });
    return res.data;
  }

  static async deleteApplication(id: string) {
    const res = await Axios.delete<{ success: boolean }>(`/cms/admin/application/${id}`);
    return res.data;
  }

  static async batchStatus(body: { applicationIds: string[]; disabled: boolean }) {
    const res = await Axios.post<BatchUpdateApplicationStatusResult>(
      "/cms/admin/application/batch-status",
      body,
    );
    return res.data;
  }

  static async batchDelete(body: { applicationIds: string[] }) {
    const res = await Axios.post<BatchDeleteApplicationsResult>(
      "/cms/admin/application/batch-delete",
      body,
    );
    return res.data;
  }

  static async batchRevokeTokens(body: { applicationIds?: string[]; userIds?: string[] }) {
    const res = await Axios.post<BatchRevokeApplicationTokensResult>(
      "/cms/admin/application/batch-revoke-tokens",
      body,
    );
    return res.data;
  }

  static async rotateToken(applicationId: string) {
    const res = await Axios.post<Application>(
      `/cms/admin/application/${applicationId}/rotate-token`,
    );
    return res.data;
  }
}
