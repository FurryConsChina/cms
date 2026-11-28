import { z } from "zod";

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
  permission: z.object({
    read: z.boolean(),
    write: z.boolean(),
  }),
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
