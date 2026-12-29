import { z } from "zod";

export const APPLICATION_SCOPES = [
  "events:read",
  "organizations:read",
  "feedback:write",
  "website:read",
] as const;

export const ApplicationScopeSchema = z.enum(APPLICATION_SCOPES);

export type ApplicationScope = z.infer<typeof ApplicationScopeSchema>;

export const DEFAULT_APPLICATION_SCOPES: readonly ApplicationScope[] = [
  "events:read",
  "organizations:read",
  "feedback:write",
];

export type ApplicationScopeGroup = "open" | "website";

export type ApplicationScopeDefinition = {
  scope: ApplicationScope;
  group: ApplicationScopeGroup;
  defaultGranted: boolean;
  selfSelectable: boolean;
  description: string;
};

export const applicationScopeLabels: Record<ApplicationScope, string> = {
  "events:read": "公开活动读取",
  "organizations:read": "公开组织读取",
  "feedback:write": "开放反馈提交",
  "website:read": "聚合接口读取",
};

export const applicationScopeGroupMeta: Record<
  ApplicationScopeGroup,
  { label: string; color: string; description: string }
> = {
  open: {
    label: "开放接口",
    color: "blue",
    description: "访问公开活动、公开组织及提交反馈接口",
  },
  website: {
    label: "聚合接口",
    color: "purple",
    description: "访问官网聚合数据与页面浏览量接口",
  },
};

export const FALLBACK_APPLICATION_SCOPE_DEFINITIONS: readonly ApplicationScopeDefinition[] = [
  {
    scope: "events:read",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: "读取公开活动列表、近期活动与活动详情",
  },
  {
    scope: "organizations:read",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: "读取公开组织详情",
  },
  {
    scope: "feedback:write",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: "通过开放接口提交反馈",
  },
  {
    scope: "website:read",
    group: "website",
    defaultGranted: false,
    selfSelectable: true,
    description: "读取官网聚合接口与页面浏览量",
  },
];

export function formatApplicationScopeDescription(description?: string | null) {
  if (!description) return "";
  return description.replace(/[（(]\s*\/[^）)]*[）)]\s*$/, "").trim();
}

export const ApplicationOwnerSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
  disabledAt: z.string().nullable(),
});

export type ApplicationOwner = z.infer<typeof ApplicationOwnerSchema>;

export const ApplicationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  scopes: z.array(ApplicationScopeSchema),
  accessToken: z.string().optional(),
  accessTokenDisabledAt: z.string().nullable().optional(),
  owner: ApplicationOwnerSchema.optional(),
  currentRpm: z.number().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable(),
  disabledAt: z.string().nullable(),
});

export type Application = z.infer<typeof ApplicationSchema>;

export type ApplicationStatusFilter = "active" | "disabled";
