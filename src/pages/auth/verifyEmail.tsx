import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Alert, App, Button, Card, Form, Input, Result, Segmented, Typography } from "antd";
import { AuthAPI } from "@/api/auth";
import { CapWidget, type CapWidgetRef } from "@/components/cap-widget/CapWidget";
import { apiErrorMessage } from "@/utils/apiError";

type VerifyMode = "verify" | "resend";

export default function VerifyEmailPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialEmail = params.get("email") ?? undefined;
  const fromRegister = params.get("from") === "register";

  const [mode, setMode] = useState<VerifyMode>(
    params.get("mode") === "resend" ? "resend" : "verify",
  );
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const cap = useRef<CapWidgetRef>(null);
  const [form] = Form.useForm();

  const handleFinish = async (values: { email: string; code?: string; captchaToken?: string }) => {
    setBusy(true);
    try {
      const email = values.email.trim();
      if (mode === "verify") {
        await AuthAPI.verifyEmail({
          email,
          code: (values.code ?? "").trim(),
        });
        message.success("邮箱验证成功");
        setVerified(true);
      } else {
        await AuthAPI.resendVerificationEmail({
          email,
          captchaToken: values.captchaToken ?? "",
        });
        message.success("如该邮箱尚未验证，新的验证码已发送至您的邮箱，请注意查收");
        setMode("verify");
      }
    } catch (e) {
      message.error(apiErrorMessage(e));
    } finally {
      cap.current?.reset();
      form.setFieldValue("captchaToken", undefined);
      setBusy(false);
    }
  };

  if (verified) {
    return (
      <div className="min-h-screen flex justify-center items-center p-4 bg-slate-100">
        <Card style={{ width: 450 }}>
          <Result
            status="success"
            title="邮箱验证成功"
            subTitle="您的账号已进入人工审批阶段。请加入 QQ群 1017445302 联系群主审批开通，审批通过后即可登录使用。"
            extra={
              <Button type="primary" onClick={() => void navigate("/auth")}>
                返回登录
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex justify-center items-center p-4 bg-slate-100">
      <Card style={{ width: 450 }}>
        <Typography.Title level={3}>邮箱验证</Typography.Title>
        {fromRegister && (
          <Alert
            type="info"
            showIcon
            title="注册成功，我们已向您的邮箱发送 6 位数字验证码（15 分钟内有效）。请完成邮箱验证后再联系管理员审批开通。"
            style={{ marginBottom: 16 }}
          />
        )}
        <Segmented
          block
          value={mode}
          onChange={(value) => {
            setMode(value as VerifyMode);
            cap.current?.reset();
            form.setFieldValue("captchaToken", undefined);
          }}
          options={[
            { label: "输入验证码", value: "verify" },
            { label: "重发验证码", value: "resend" },
          ]}
        />
        <Form
          form={form}
          layout="vertical"
          initialValues={{ email: initialEmail }}
          onFinish={(values: { email: string; code?: string; captchaToken?: string }) => {
            void handleFinish(values);
          }}
          className="mt-4"
        >
          <Form.Item
            label="账号邮箱"
            name="email"
            rules={[
              { required: true, message: "请输入邮箱" },
              { type: "email", message: "无效的邮箱" },
            ]}
          >
            <Input type="email" autoComplete="email" placeholder="请输入注册邮箱" />
          </Form.Item>

          {mode === "verify" ? (
            <Form.Item
              label="邮箱验证码"
              name="code"
              rules={[
                { required: true, message: "请输入 6 位数字验证码" },
                { pattern: /^\d{6}$/, message: "请输入 6 位数字验证码" },
              ]}
            >
              <Input
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="请输入 6 位数字验证码"
              />
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="captchaToken"
                hidden
                rules={[{ required: true, message: "请先完成人机验证" }]}
              >
                <Input />
              </Form.Item>
              <div style={{ marginBottom: 16 }}>
                <CapWidget
                  ref={cap}
                  apiEndpoint="https://cap.furrycons.cn/5ddbdcfd4c/"
                  onSolve={(token) => form.setFieldValue("captchaToken", token)}
                />
              </div>
            </>
          )}

          <Button type="primary" htmlType="submit" loading={busy} block>
            {mode === "verify" ? "验证邮箱" : "重新发送验证码"}
          </Button>
        </Form>
        <div className="mt-4">
          <Link to="/auth">返回登录</Link>
        </div>
      </Card>
    </div>
  );
}
