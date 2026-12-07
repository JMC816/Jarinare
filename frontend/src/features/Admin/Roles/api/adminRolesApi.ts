import { backendClient } from '@/shared/api/backendClient';

export interface AdminRole {
  id: string;
  code: string;
  name: string;
  permissions: string[];
  menuOrder?: number[];
  createdAt: string;
}

export interface AdminAccount {
  idx: string;
  email: string | null;
  name: string;
  status: string;
  lastLoginAt: string | null;
  role: { id: string; code: string; name: string } | null;
  createdAt: string;
}

export interface UserSearchResult {
  idx: string;
  name: string;
  email: string | null;
  role: string;
}

export const listRolesApi = async (): Promise<AdminRole[]> => {
  const { data } = await backendClient.get<AdminRole[]>('/api/admin/roles');
  return data;
};

export const createRoleApi = async (dto: { code: string; name: string; permissions: string[] }) => {
  const { data } = await backendClient.post('/api/admin/roles', dto);
  return data as AdminRole;
};

export const updateRoleApi = async (id: string, dto: { name?: string; permissions?: string[]; menuOrder?: number[] }) => {
  const { data } = await backendClient.patch(`/api/admin/roles/${id}`, dto);
  return data as AdminRole;
};

export const deleteRoleApi = async (id: string) => {
  const { data } = await backendClient.delete(`/api/admin/roles/${id}`);
  return data;
};

export const listAdminsApi = async (): Promise<AdminAccount[]> => {
  const { data } = await backendClient.get<AdminAccount[]>('/api/admin/admins');
  return data;
};

export const assignAdminApi = async (dto: { userIdx: number; roleId: number }) => {
  const { data } = await backendClient.post('/api/admin/admins', dto);
  return data;
};

export const updateAdminRoleApi = async (idx: string, roleId: number) => {
  const { data } = await backendClient.patch(`/api/admin/users/${idx}/role`, { roleId });
  return data;
};

export const removeAdminApi = async (idx: string) => {
  const { data } = await backendClient.delete(`/api/admin/admins/${idx}`);
  return data;
};

export const setAdminStatusApi = async (idx: string, active: boolean): Promise<{ success: boolean }> => {
  const { data } = await backendClient.patch(`/api/admin/admins/${idx}/status`, { active });
  return data;
};

export const createAdminAccountApi = async (dto: { email: string; name: string; roleId: number }): Promise<{ success: boolean; tempPassword: string }> => {
  const { data } = await backendClient.post('/api/admin/admins/create', dto);
  return data;
};

export const searchUsersApi = async (q: string): Promise<UserSearchResult[]> => {
  const { data } = await backendClient.get('/api/admin/users', { params: { q, status: 'active' } });
  return (data as { items?: UserSearchResult[] }).items ?? (data as UserSearchResult[]);
};
