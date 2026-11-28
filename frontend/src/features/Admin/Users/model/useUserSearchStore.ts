/**
 * @role: features/model — 회원 검색 조건 Zustand 스토어
 * @rule: 검색 상태만 관리
 */
import { create } from 'zustand';
import type { AdminUserSearchParams, UserProvider, UserSearchField, UserSortOrder, UserStatus } from '../types/userAdminType';

interface UserSearchStore extends AdminUserSearchParams {
  selectedIdx: string | null;
  setField: (field: UserSearchField) => void;
  setQuery: (query: string) => void;
  setProvider: (provider: UserProvider | 'all') => void;
  setStatus: (status: UserStatus | 'all') => void;
  setSort: (sort: UserSortOrder) => void;
  setPage: (page: number) => void;
  setSelectedIdx: (idx: string | null) => void;
  reset: () => void;
}

const initialState: AdminUserSearchParams & { selectedIdx: string | null } = {
  field: 'all',
  query: '',
  provider: 'all',
  status: 'all',
  sort: 'createdAt_desc',
  page: 1,
  selectedIdx: null,
};

export const useUserSearchStore = create<UserSearchStore>((set) => ({
  ...initialState,
  setField: (field) => set({ field, page: 1 }),
  setQuery: (query) => set({ query, page: 1 }),
  setProvider: (provider) => set({ provider, page: 1 }),
  setStatus: (status) => set({ status, page: 1 }),
  setSort: (sort) => set({ sort, page: 1 }),
  setPage: (page) => set({ page }),
  setSelectedIdx: (selectedIdx) => set({ selectedIdx }),
  reset: () => set(initialState),
}));
