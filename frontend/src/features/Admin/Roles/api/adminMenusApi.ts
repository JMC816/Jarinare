import { backendClient } from '@/shared/api/backendClient';

export type AccessLevel = 'none' | 'read' | 'manage';

export interface MenuTreeItem {
  id: number;
  code: string;
  name: string;
  path: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  readPermission: string | null;
  managePermission: string | null;
  access: AccessLevel;
  children: MenuTreeItem[];
}

export const getMyMenusApi = async (): Promise<MenuTreeItem[]> => {
  const { data } = await backendClient.get<MenuTreeItem[]>('/api/admin/menus/me');
  return data;
};

export const getMenusForRoleApi = async (roleId: string): Promise<MenuTreeItem[]> => {
  const { data } = await backendClient.get<MenuTreeItem[]>(`/api/admin/menus/role/${roleId}`);
  return data;
};

export const createMenuApi = async (dto: {
  name: string;
  path: string;
  icon?: string;
  parentId?: number | null;
  readPermission?: string;
  managePermission?: string;
}) => {
  const { data } = await backendClient.post('/api/admin/menus', dto);
  return data;
};

export const updateMenuApi = async (
  id: number,
  dto: { name?: string; path?: string; icon?: string | null; parentId?: number | null; sortOrder?: number; isActive?: boolean },
) => {
  const { data } = await backendClient.patch(`/api/admin/menus/${id}`, dto);
  return data;
};
