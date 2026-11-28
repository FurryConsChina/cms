export type User = {
  email: string;
  id: string;
  name: string;
  role: string;
  emailVerifiedAt: string | null;
  approvedAt: string | null;
};

export type AdminUser = User & {
  disabledAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type UserStatusFilter = "active" | "disabled" | "pending_verification" | "pending_approval";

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
