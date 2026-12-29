import { Checkbox, Flex, Space, Tag, Tooltip, Typography } from "antd";
import type { ApplicationScope, ApplicationScopeDefinition } from "@/types/application";

const { Text } = Typography;

const groupLabels: Record<ApplicationScopeDefinition["group"], { label: string; color: string }> = {
  open: { label: "开放接口", color: "blue" },
  website: { label: "官网聚合", color: "purple" },
};

export function ApplicationScopeTags({
  scopes,
  definitions,
}: {
  scopes?: ApplicationScope[];
  definitions: readonly ApplicationScopeDefinition[];
}) {
  if (!scopes?.length) {
    return <Text type="secondary">无权限</Text>;
  }

  const defMap = new Map(definitions.map((item) => [item.scope, item]));

  return (
    <Flex wrap gap={4} style={{ maxWidth: 260 }}>
      {scopes.map((scope) => {
        const def = defMap.get(scope);
        const color = def?.group === "website" ? "purple" : "blue";
        const tag = (
          <Tag key={scope} color={color} style={{ marginInlineEnd: 0 }}>
            {scope}
          </Tag>
        );
        return def?.description ? (
          <Tooltip key={scope} title={def.description}>
            {tag}
          </Tooltip>
        ) : (
          tag
        );
      })}
    </Flex>
  );
}

export function ApplicationScopesSelector({
  value = [],
  onChange,
  definitions,
  isAdminMode = false,
  disabled = false,
}: {
  value?: ApplicationScope[];
  onChange?: (next: ApplicationScope[]) => void;
  definitions: readonly ApplicationScopeDefinition[];
  isAdminMode?: boolean;
  disabled?: boolean;
}) {
  return (
    <Checkbox.Group
      value={value}
      disabled={disabled}
      onChange={(checked) => onChange?.(checked)}
      className="w-full"
    >
      <Space orientation="vertical" size={8} className="w-full">
        {definitions.map((item) => {
          const itemDisabled = disabled || (!isAdminMode && !item.selfSelectable);
          const groupMeta = groupLabels[item.group];
          return (
            <div
              key={item.scope}
              className="rounded-lg border border-slate-200 px-3 py-2 bg-slate-50/50"
            >
              <Checkbox value={item.scope} disabled={itemDisabled} className="w-full">
                <Space orientation="vertical" size={2}>
                  <Space size={6} wrap>
                    <Text code>{item.scope}</Text>
                    <Tag color={groupMeta.color} style={{ marginInlineEnd: 0 }}>
                      {groupMeta.label}
                    </Tag>
                    {!isAdminMode && !item.selfSelectable && (
                      <Tag style={{ marginInlineEnd: 0 }}>仅管理员可调整</Tag>
                    )}
                  </Space>
                  <Text type="secondary" className="text-xs">
                    {item.description}
                  </Text>
                </Space>
              </Checkbox>
            </div>
          );
        })}
      </Space>
    </Checkbox.Group>
  );
}
