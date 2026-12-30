import Axios from "@/api";
import { InferZodType } from "@/types/common";
import { List } from "@/types/request";
import {
  Application,
  ApplicationScopeSchema,
  type ApplicationScope,
  type ApplicationScopeDefinition,
  type ApplicationStatusFilter,
} from "@/types/application";
import { z } from "zod";

export const EditApplicationApiBody = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
  scopes: z.array(ApplicationScopeSchema).min(1, "请至少选择一项权限范围"),
});

export type ApplicationListQuery = {
  current?: number;
  pageSize?: number;
  search?: string;
  status?: ApplicationStatusFilter;
  scope?: ApplicationScope;
};

export class ApplicationApi {
  static async getScopes() {
    const res = await Axios.get<{ scopes: ApplicationScopeDefinition[] }>(
      "/cms/application/scopes",
    );
    return res.data.scopes;
  }

  static async getApplicationList(
    current = 1,
    pageSize = 20,
    filters?: Omit<ApplicationListQuery, "current" | "pageSize">,
  ) {
    const res = await Axios.get<List<Application>>("/cms/application", {
      params: { current, pageSize, ...filters },
    });
    return res.data;
  }

  static async getApplicationDetail(id: string) {
    const res = await Axios.get<Application>(`/cms/application/${id}`);
    return res.data;
  }

  static async createApplication(application: InferZodType<typeof EditApplicationApiBody>) {
    const res = await Axios.post<Application>("/cms/application", application);
    return res.data;
  }

  static async updateApplication(
    id: string,
    application: InferZodType<typeof EditApplicationApiBody>,
  ) {
    const res = await Axios.post<Application>(`/cms/application/${id}`, application);
    return res.data;
  }

  static async deleteApplication(id: string) {
    const res = await Axios.delete<{ success: boolean }>(`/cms/application/${id}`);
    return res.data;
  }
}
