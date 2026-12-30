import { Tabs, Typography } from "antd";
import { Outlet, useMatch, useNavigate } from "react-router";
import DefaultContainer from "@/components/layout/Container";

const settingsTabs = [
  { key: "site", label: "站点设置" },
  { key: "operations", label: "运维与缓存" },
  { key: "webhook", label: "Webhook 回调" },
];

export default function AdminSettingsLayout() {
  const navigate = useNavigate();
  const sectionMatch = useMatch("/admin/settings/:section");
  const activeKey = sectionMatch?.params.section ?? "site";

  return (
    <div className="space-y-4">
      <DefaultContainer className="sticky top-0 z-20">
        <Typography.Title level={3} className="m-0">
          系统设置
        </Typography.Title>
      </DefaultContainer>
      <nav aria-label="系统设置导航">
        <Tabs
          activeKey={activeKey}
          className="[&_.ant-tabs-nav]:mb-0 [&_.ant-tabs-nav::before]:border-b-0"
          items={settingsTabs}
          onChange={(key) => {
            void navigate(`/admin/settings/${key}`);
          }}
        />
      </nav>
      <Outlet />
    </div>
  );
}
