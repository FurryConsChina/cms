import useAuthStore from "@/stores/auth";
import { useMutation } from "@tanstack/react-query";
import { AuthAPI } from "@/api/auth";
import { Alert, Button, Card, Flex, App, Typography, Form, Input, Segmented } from "antd";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { IconFileDescription } from "@tabler/icons-react";
import { CapWidget, CapWidgetRef } from "@/components/cap-widget/CapWidget";
import { apiErrorMessage } from "@/utils/apiError";
import { AxiosError } from "axios";

const { Link } = Typography;

export default function Auth() {
  const { login, refreshToken } = useAuthStore();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const capWidgetRef = useRef<CapWidgetRef>(null);

  const [currentSegment, setCurrentSegment] = useState<"login" | "register" | "reset">("login");
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [pendingApprovalHint, setPendingApprovalHint] = useState(false);

  const goToVerifyEmail = (email?: string) => {
    const trimmed = email?.trim();
    const query = trimmed ? `?email=${encodeURIComponent(trimmed)}` : "";
    void navigate(`/auth/verify-email${query}`);
  };

  const loginMutation = useMutation({
    mutationFn: AuthAPI.login,
    onSuccess: (data) => {
      login(data.user);
      refreshToken(data.token);
      void navigate("/dashboard");
      message.success("登录成功");
    },
    onError: (error) => {
      capWidgetRef.current?.reset();
      form.setFieldValue("captchaToken", undefined);
      setUnverifiedEmail(null);
      setPendingApprovalHint(false);
      if (error instanceof AxiosError) {
        if (error.response?.status === 404) {
          message.error("邮箱或密码错误");
          return;
        }
        const code = (error.response?.data as { code?: string } | undefined)?.code;
        if (code === "E_EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(String(form.getFieldValue("email") ?? "").trim());
        } else if (code === "E_ACCOUNT_PENDING_APPROVAL") {
          setPendingApprovalHint(true);
        }
        message.error(apiErrorMessage(error, "登录失败"));
      } else {
        message.error("登录失败: 未知错误");
      }
    },
  });

  const registerMutation = useMutation({
    mutationFn: AuthAPI.register,
    onSuccess: (data) => {
      if (data.token) {
        login(data.user);
        refreshToken(data.token);
        void navigate("/dashboard");
        message.success("注册成功");
        return;
      }
      capWidgetRef.current?.reset();
      form.resetFields();
      message.success("注册成功，请查收邮箱中的验证码完成激活");
      void navigate(
        `/auth/verify-email?email=${encodeURIComponent(data.user.email)}&from=register`,
      );
    },
    onError: (error) => {
      capWidgetRef.current?.reset();
      form.setFieldValue("captchaToken", undefined);
      if (error instanceof AxiosError) {
        if (error.response?.status === 409) {
          message.error("该邮箱已被注册");
          return;
        }
        message.error(apiErrorMessage(error, "注册失败"));
      } else {
        message.error("注册失败: 未知错误");
      }
    },
  });

  const handleFinish = (values: {
    name: string;
    email: string;
    password: string;
    captchaToken: string;
  }) => {
    if (currentSegment === "login") {
      loginMutation.mutate(values);
    } else if (currentSegment === "register") {
      registerMutation.mutate({
        name: values.name,
        email: values.email,
        password: values.password,
        captchaToken: values.captchaToken,
      });
    }
  };

  return (
    <div
      className="h-screen"
      style={{
        background: "radial-gradient(#e0f2fe,transparent)",
        backdropFilter: "blur(5px)",
      }}
    >
      <Flex
        justify="center"
        className="items-center md:items-end"
        style={{ height: "100%" }}
        vertical
      >
        <Card
          className="w-full md:w-96 h-full"
          style={{ margin: 20, borderRadius: 8 }}
          styles={{ body: { height: "100%" } }}
        >
          <Flex vertical justify="space-between" style={{ height: "100%" }}>
            <div>
              <Segmented
                value={currentSegment}
                block
                size="middle"
                style={{ marginBottom: 8 }}
                onChange={(value) => {
                  setCurrentSegment(value as "login" | "register" | "reset");
                  setUnverifiedEmail(null);
                  setPendingApprovalHint(false);
                  form.resetFields();
                  capWidgetRef.current?.reset();
                }}
                options={[
                  { label: "登录", value: "login" },
                  { label: "注册", value: "register" },
                ]}
              />

              {currentSegment === "register" && (
                <Alert
                  type="info"
                  showIcon
                  title="新账号注册后需先通过邮箱验证码激活，再由管理员人工审批通过后方可登录。完成邮箱验证后请加入 QQ群 1017445302 联系群主审批开通，感谢您的支持与配合。"
                  style={{ marginBottom: 12 }}
                />
              )}

              {currentSegment === "login" && unverifiedEmail !== null && (
                <Alert
                  type="warning"
                  showIcon
                  title="该账号尚未完成邮箱验证，请先验证邮箱后再登录。"
                  action={
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => goToVerifyEmail(unverifiedEmail)}
                    >
                      前往验证
                    </Button>
                  }
                  style={{ marginBottom: 12 }}
                />
              )}

              {currentSegment === "login" && pendingApprovalHint && (
                <Alert
                  type="info"
                  showIcon
                  title="您的邮箱已验证，账号正在等待管理员审批。请加入 QQ群 1017445302 联系群主审批开通。"
                  style={{ marginBottom: 12 }}
                />
              )}

              <Form form={form} onFinish={handleFinish} layout="vertical">
                {currentSegment === "register" && (
                  <Form.Item
                    label="用户名"
                    name="name"
                    rules={[
                      { required: true, message: "请输入您的昵称" },
                      { min: 2, message: "昵称至少2个字符" },
                      { max: 20, message: "昵称最多20个字符" },
                    ]}
                    style={{ marginBottom: 16 }}
                  >
                    <Input autoComplete="username" placeholder="请输入您的昵称" />
                  </Form.Item>
                )}
                <Form.Item
                  label="邮箱"
                  name="email"
                  rules={[
                    { required: true, message: "请输入邮箱" },
                    { type: "email", message: "无效的邮箱" },
                  ]}
                  style={{ marginBottom: 16 }}
                >
                  <Input type="email" autoComplete="email" placeholder="请输入您的邮箱" />
                </Form.Item>
                <Form.Item
                  label="密码"
                  name="password"
                  rules={[
                    { required: true, message: "请输入密码" },
                    { min: currentSegment === "register" ? 8 : 1, message: "注册密码至少8位" },
                    { max: 64, message: "密码最多64位" },
                  ]}
                  style={{ marginBottom: 16 }}
                >
                  <Input.Password
                    placeholder="请输入您的密码"
                    autoComplete={
                      currentSegment === "register" ? "new-password" : "current-password"
                    }
                  />
                </Form.Item>
                {currentSegment === "login" && (
                  <Flex justify="space-between" style={{ marginTop: 8 }}>
                    <Link href="/auth/reset-password" style={{ fontSize: 14 }}>
                      忘记密码了吗？
                    </Link>
                    <Link
                      onClick={() =>
                        goToVerifyEmail(form.getFieldValue("email") as string | undefined)
                      }
                      style={{ fontSize: 14 }}
                    >
                      验证邮箱
                    </Link>
                  </Flex>
                )}
                <Form.Item
                  name="captchaToken"
                  hidden
                  rules={[
                    {
                      validator: (_, value) => {
                        if (!value) {
                          message.error("请先完成人机验证");
                          return Promise.reject();
                        }
                        return Promise.resolve();
                      },
                    },
                  ]}
                />
                <CapWidget
                  ref={capWidgetRef}
                  apiEndpoint="https://cap.furrycons.cn/5ddbdcfd4c/"
                  onSolve={(token) => {
                    console.log("token:", token);
                    form.setFieldValue("captchaToken", token);
                  }}
                  onProgress={(progress) => console.log(progress)}
                  onCapError={(message) => console.error(message)}
                />
                <Button
                  type="primary"
                  htmlType="submit"
                  block
                  loading={loginMutation.isPending || registerMutation.isPending}
                  style={{ marginTop: 24 }}
                >
                  {currentSegment === "login" ? "登录" : "注册"}
                </Button>
              </Form>
            </div>
            <Flex justify="center">
              <Link href="https://docs.furrycons.cn" target="_blank">
                <IconFileDescription color="gray" size="18" />
              </Link>
            </Flex>
          </Flex>
        </Card>
      </Flex>
    </div>
  );
}
