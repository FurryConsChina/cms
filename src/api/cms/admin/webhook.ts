import Axios from "@/api";
import type { List, PageQuery } from "@/types/request";
import type {
  CreateWebhookBody,
  UpdateWebhookBody,
  WebhookDeliveryDetail,
  WebhookDeliveryListItem,
  WebhookDeliveryStatus,
  WebhookDeliveryTrigger,
  WebhookEvent,
  WebhookEventDefinition,
  WebhookEventName,
  WebhookItem,
  WebhookProvider,
  WebhookStatusFilter,
} from "@/types/webhook";

export type AdminWebhookListQuery = PageQuery & {
  search?: string;
  provider?: WebhookProvider;
  status?: WebhookStatusFilter;
  event?: WebhookEvent;
};

export type AdminWebhookDeliveryListQuery = PageQuery & {
  webhookId?: string;
  event?: WebhookEventName;
  status?: WebhookDeliveryStatus;
  trigger?: WebhookDeliveryTrigger;
  createdFrom?: string;
  createdTo?: string;
};

export class AdminWebhookApi {
  static async listEvents() {
    const res = await Axios.get<{ events: WebhookEventDefinition[] }>("/cms/admin/webhook/events");
    return res.data.events;
  }

  static async list(params: AdminWebhookListQuery) {
    const res = await Axios.get<List<WebhookItem>>("/cms/admin/webhook", { params });
    return res.data;
  }

  static async detail(id: string) {
    const res = await Axios.get<WebhookItem>(`/cms/admin/webhook/${id}`);
    return res.data;
  }

  static async create(body: CreateWebhookBody) {
    const res = await Axios.post<WebhookItem>("/cms/admin/webhook", body);
    return res.data;
  }

  static async update(id: string, body: UpdateWebhookBody) {
    const res = await Axios.patch<WebhookItem>(`/cms/admin/webhook/${id}`, body);
    return res.data;
  }

  static async delete(id: string) {
    const res = await Axios.delete<{ success: boolean }>(`/cms/admin/webhook/${id}`);
    return res.data;
  }

  static async test(id: string) {
    const res = await Axios.post<WebhookDeliveryDetail>(`/cms/admin/webhook/${id}/test`);
    return res.data;
  }

  static async listDeliveries(params: AdminWebhookDeliveryListQuery) {
    const res = await Axios.get<List<WebhookDeliveryListItem>>("/cms/admin/webhook/deliveries", {
      params,
    });
    return res.data;
  }

  static async deliveryDetail(id: string) {
    const res = await Axios.get<WebhookDeliveryDetail>(`/cms/admin/webhook/deliveries/${id}`);
    return res.data;
  }

  static async retryDelivery(id: string) {
    const res = await Axios.post<WebhookDeliveryDetail>(
      `/cms/admin/webhook/deliveries/${id}/retry`,
    );
    return res.data;
  }
}
