import { EditApplicationApiBody } from "@/api/cms/application";
import { ApplicationScopesSelector } from "@/components/application/ApplicationScopesField";
import { useApplicationScopes } from "@/hooks/api/application/useApplicationScopes";
import { InferZodType } from "@/types/common";
import {
  DEFAULT_APPLICATION_SCOPES,
  type Application,
  type ApplicationScope,
} from "@/types/application";
import { useZodValidateData as validateData } from "@/utils/form";
import { apiErrorMessage } from "@/utils/apiError";
import { pickBy } from "es-toolkit";
import { App, Button, Flex, Form, Input, Modal } from "antd";

const { TextArea } = Input;

type EditorProps = {
  onClose: () => void;
  editingApplication: Application | null;
  onSave: (value: InferZodType<typeof EditApplicationApiBody>, id?: string) => Promise<unknown>;
  isAdminMode?: boolean;
};

export default function ApplicationEditor({
  opened,
  onClose,
  editingApplication,
  onSave,
  isAdminMode = false,
}: EditorProps & { opened: boolean }) {
  return (
    <Modal
      open={opened}
      onCancel={onClose}
      title={editingApplication?.id ? "编辑应用" : "添加应用"}
      centered
      destroyOnHidden
      footer={null}
      width={560}
    >
      <EditorContent
        editingApplication={editingApplication}
        onClose={onClose}
        onSave={onSave}
        isAdminMode={isAdminMode}
      />
    </Modal>
  );
}

function EditorContent({ editingApplication, onClose, onSave, isAdminMode = false }: EditorProps) {
  const { message, modal } = App.useApp();
  const { scopes: scopeDefinitions } = useApplicationScopes();
  const cleanedApplication = editingApplication
    ? pickBy(editingApplication, (v) => v !== "" && v != null)
    : {};
  const [form] = Form.useForm();

  const defaultScopes: ApplicationScope[] = (() => {
    const granted = scopeDefinitions
      .filter((item) => item.defaultGranted && (isAdminMode || item.selfSelectable))
      .map((item) => item.scope);
    return granted.length > 0 ? granted : [...DEFAULT_APPLICATION_SCOPES];
  })();

  const initialValues = {
    name: cleanedApplication.name,
    description: cleanedApplication.description,
    scopes: editingApplication?.id ? (editingApplication.scopes ?? []) : defaultScopes,
  };

  const onSubmit = async (value: InferZodType<typeof EditApplicationApiBody>) => {
    try {
      await onSave(value, editingApplication?.id);
      message.success(editingApplication?.id ? "更新应用成功" : "创建应用成功");
      return onClose();
    } catch (error) {
      message.error(apiErrorMessage(error));
    }
  };

  const handleFinish = (value: typeof initialValues) => {
    const selfSelectableSet = new Set(
      scopeDefinitions.filter((item) => item.selfSelectable).map((item) => item.scope),
    );
    const submitScopes = isAdminMode
      ? value.scopes
      : (value.scopes ?? []).filter((scope) => selfSelectableSet.has(scope));

    const processedValues = validateData(
      {
        ...value,
        scopes: submitScopes,
      },
      EditApplicationApiBody,
    );
    if (processedValues.errors.length > 0) {
      modal.warning({
        title: "接口数据校验失败☹️",
        content: processedValues.prettyErrors,
      });
      return;
    }
    if (processedValues.values) {
      void onSubmit(processedValues.values);
    }
  };

  return (
    <Form form={form} onFinish={handleFinish} layout="vertical" initialValues={initialValues}>
      <Form.Item
        label="应用名称"
        required
        name="name"
        rules={[{ required: true, message: "请输入应用名称" }]}
      >
        <Input placeholder="请输入应用名称" />
      </Form.Item>

      <Form.Item label="应用描述" name="description">
        <TextArea placeholder="请输入应用描述" autoSize={{ minRows: 3 }} />
      </Form.Item>

      <Form.Item
        label="权限范围"
        required
        name="scopes"
        rules={[{ required: true, type: "array", min: 1, message: "请至少选择一项权限范围" }]}
      >
        <ApplicationScopesSelector definitions={scopeDefinitions} isAdminMode={isAdminMode} />
      </Form.Item>

      <Flex justify="flex-end" style={{ marginTop: 16 }}>
        <Button type="primary" htmlType="submit">
          提交
        </Button>
      </Flex>
    </Form>
  );
}
