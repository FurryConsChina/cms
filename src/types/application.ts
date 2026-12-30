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
  "events:read": "活动读取",
  "organizations:read": "组织读取",
  "feedback:write": "提交反馈",
  "website:read": "聚合接口读取",
};

export const applicationScopeDescriptions: Record<ApplicationScope, string> = {
  "events:read": "读取活动列表、近期活动与活动详情",
  "organizations:read": "读取组织详情",
  "feedback:write": "通过接口直接反馈意见",
  "website:read": "读取官网聚合接口与页面浏览量",
};

export const applicationScopeGroupMeta: Record<
  ApplicationScopeGroup,
  { label: string; color: string; description: string; tooltip?: string }
> = {
  open: {
    label: "开放接口",
    color: "blue",
    description: "访问公开API能力",
  },
  website: {
    label: "聚合接口",
    color: "purple",
    description: "访问网站聚合接口能力",
    tooltip: "你可以调用不在开放文档中记录的网站接口，但这些接口随时会发生变更，请勿过于依赖。",
  },
};

export const FALLBACK_APPLICATION_SCOPE_DEFINITIONS: readonly ApplicationScopeDefinition[] = [
  {
    scope: "events:read",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: applicationScopeDescriptions["events:read"],
  },
  {
    scope: "organizations:read",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: applicationScopeDescriptions["organizations:read"],
  },
  {
    scope: "feedback:write",
    group: "open",
    defaultGranted: true,
    selfSelectable: true,
    description: applicationScopeDescriptions["feedback:write"],
  },
  {
    scope: "website:read",
    group: "website",
    defaultGranted: false,
    selfSelectable: true,
    description: applicationScopeDescriptions["website:read"],
  },
];

export function formatApplicationScopeDescription(description?: string | null) {
  if (!description) return "";
  return description.replace(/[（(]\s*\/[^）)]*[）)]\s*$/, "").trim();
}

export function getApplicationScopeDescription(
  item: Pick<ApplicationScopeDefinition, "scope" | "description">,
) {
  return (
    applicationScopeDescriptions[item.scope] ?? formatApplicationScopeDescription(item.description)
  );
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
