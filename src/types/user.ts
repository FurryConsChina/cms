export type User = {
  email: string;
  id: string;
  name: string;
  role: string;
};

export type AdminUser = User & {
  disabledAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type UserStatusFilter = "active" | "disabled";

export enum UserRole {
  Admin = "admin",
  Editor = "editor",
  User = "user",
}

export const UserRoleText: Record<UserRole, string> = {
  [UserRole.Admin]: "管理员",
  [UserRole.Editor]: "编辑",
  [UserRole.User]: "普通用户",
};
