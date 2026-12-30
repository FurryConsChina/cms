import { Checkbox, Space, Tag, Tooltip, Typography } from "antd";
import { IconCheck, IconHelpCircle, IconX } from "@tabler/icons-react";
import {
  applicationScopeGroupMeta,
  applicationScopeLabels,
  getApplicationScopeDescription,
  type ApplicationScope,
  type ApplicationScopeDefinition,
  type ApplicationScopeGroup,
} from "@/types/application";

const { Text } = Typography;

const GROUP_ORDER: readonly ApplicationScopeGroup[] = ["open", "website"];

function groupDefinitions(definitions: readonly ApplicationScopeDefinition[]) {
  return GROUP_ORDER.map((group) => ({
    group,
    meta: applicationScopeGroupMeta[group],
    items: definitions.filter((item) => item.group === group),
  })).filter((entry) => entry.items.length > 0);
}

export function ApplicationScopeTags({
  scopes,
  definitions,
}: {
  scopes?: ApplicationScope[];
  definitions: readonly ApplicationScopeDefinition[];
}) {
  const scopeSet = new Set(scopes ?? []);
  const groups = groupDefinitions(definitions).map((entry) => {
    const granted = entry.items.filter((item) => scopeSet.has(item.scope));
    return { ...entry, granted };
  });

  return (
    <div className="flex flex-col gap-1">
      {groups.map((entry) => {
        const hasGranted = entry.granted.length > 0;
        const isPartial =
          hasGranted && entry.items.length > 1 && entry.granted.length < entry.items.length;
        const label = isPartial
          ? `${entry.meta.label}（${entry.granted.length}/${entry.items.length}）`
          : entry.meta.label;

        return (
          <div key={entry.group} className="inline-flex items-center gap-1.5">
            <Text type={hasGranted ? undefined : "secondary"} className="text-xs leading-4">
              {label}
            </Text>
            <span
              className={`inline-flex items-center justify-center leading-none ${
                hasGranted ? "text-emerald-600" : "text-red-500"
              }`}
              aria-label={hasGranted ? "已授权" : "未授权"}
            >
              {hasGranted ? <IconCheck size={14} stroke={2.2} /> : <IconX size={14} stroke={2.2} />}
            </span>
          </div>
        );
      })}
    </div>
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
  const groups = groupDefinitions(definitions);
  const selectedSet = new Set(value);

  if (!isAdminMode) {
    const toggleGroup = (items: ApplicationScopeDefinition[], checked: boolean) => {
      const selectableScopes = items
        .filter((item) => item.selfSelectable)
        .map((item) => item.scope);
      const selectableSet = new Set(selectableScopes);
      const nextSet = new Set(value.filter((scope) => !selectableSet.has(scope)));
      if (checked) {
        for (const scope of selectableScopes) {
          nextSet.add(scope);
        }
      }
      const ordered = definitions.map((item) => item.scope).filter((scope) => nextSet.has(scope));
      onChange?.(ordered);
    };

    return (
      <Space orientation="vertical" size={8} className="w-full">
        {groups.map((entry) => {
          const selectableItems = entry.items.filter((item) => item.selfSelectable);
          const groupDisabled = disabled || selectableItems.length === 0;
          const selectedCount = selectableItems.filter((item) =>
            selectedSet.has(item.scope),
          ).length;
          const allSelected =
            selectableItems.length > 0 && selectedCount === selectableItems.length;
          const partialSelected = selectedCount > 0 && selectedCount < selectableItems.length;
          const itemLabels = entry.items
            .map((item) => applicationScopeLabels[item.scope] ?? item.scope)
            .join("、");

          const descriptionText =
            entry.items.length > 1
              ? `${entry.meta.description}（${itemLabels}）`
              : entry.meta.description;

          return (
            <div
              key={entry.group}
              className="rounded-lg border border-slate-200 px-3 py-2.5 bg-slate-50/50"
            >
              <Checkbox
                checked={allSelected}
                indeterminate={partialSelected}
                disabled={groupDisabled}
                onChange={(event) => toggleGroup(entry.items, event.target.checked)}
                className="w-full"
              >
                <Space orientation="vertical" size={2}>
                  <Space size={6} wrap>
                    <Text strong>{entry.meta.label}</Text>
                    {selectableItems.length === 0 && (
                      <Tag style={{ marginInlineEnd: 0 }}>仅管理员可调整</Tag>
                    )}
                  </Space>
                  <div className="inline-flex items-center gap-1 flex-wrap">
                    <Text type="secondary" className="text-xs leading-4">
                      {descriptionText}
                    </Text>
                    {entry.meta.tooltip && (
                      <Tooltip title={entry.meta.tooltip}>
                        <span
                          className="inline-flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-help leading-none"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                          }}
                        >
                          <IconHelpCircle size={14} />
                        </span>
                      </Tooltip>
                    )}
                  </div>
                </Space>
              </Checkbox>
            </div>
          );
        })}
      </Space>
    );
  }

  return (
    <Checkbox.Group
      value={value}
      disabled={disabled}
      onChange={(checked) => onChange?.(checked)}
      className="w-full"
    >
      <Space orientation="vertical" size={12} className="w-full">
        {groups.map((entry) => (
          <div key={entry.group} className="space-y-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Tag color={entry.meta.color} style={{ marginInlineEnd: 0 }}>
                {entry.meta.label}
              </Tag>
              <Text type="secondary" className="text-xs leading-4">
                {entry.meta.description}
              </Text>
              {entry.meta.tooltip && (
                <Tooltip title={entry.meta.tooltip}>
                  <span className="inline-flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-help leading-none">
                    <IconHelpCircle size={14} />
                  </span>
                </Tooltip>
              )}
            </div>
            <Space orientation="vertical" size={6} className="w-full">
              {entry.items.map((item) => {
                const desc = getApplicationScopeDescription(item);
                return (
                  <div
                    key={item.scope}
                    className="rounded-lg border border-slate-200 px-3 py-2 bg-slate-50/50"
                  >
                    <Checkbox value={item.scope} disabled={disabled} className="w-full">
                      <Space orientation="vertical" size={2}>
                        <Space size={6} wrap>
                          <Text strong>{applicationScopeLabels[item.scope] ?? item.scope}</Text>
                          <Text type="secondary" className="text-xs">
                            {item.scope}
                          </Text>
                        </Space>
                        {desc && (
                          <Text type="secondary" className="text-xs">
                            {desc}
                          </Text>
                        )}
                      </Space>
                    </Checkbox>
                  </div>
                );
              })}
            </Space>
          </div>
        ))}
      </Space>
    </Checkbox.Group>
  );
}
