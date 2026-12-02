/**
 * @role: pages — 어드민 역할·권한 관리
 * @rule: 레이아웃 조합 + 역할·메뉴·어드민·활동로그 관리 UI
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import {
  listRolesApi, createRoleApi, updateRoleApi, deleteRoleApi,
  listAdminsApi, updateAdminRoleApi, removeAdminApi, createAdminAccountApi,
  type AdminRole, type AdminAccount,
} from '@/features/Admin/Roles/api/adminRolesApi';
import {
  getMenusForRoleApi, type MenuTreeItem, type AccessLevel,
} from '@/features/Admin/Roles/api/adminMenusApi';
import { listAuditLogsApi, getAuditLogApi, type AuditLogItem, type AuditLogDetail } from '@/features/Admin/Roles/api/adminAuditApi';

// ── 유틸 ─────────────────────────────────────────────────────────────────────

function flattenMenus(items: MenuTreeItem[]): MenuTreeItem[] {
  return items.flatMap(m => [m, ...flattenMenus(m.children)]);
}

function computePermissions(menus: MenuTreeItem[], access: Record<number, AccessLevel>): string[] {
  const perms = new Set<string>();
  for (const m of flattenMenus(menus)) {
    const a = access[m.id] ?? 'none';
    if ((a === 'read' || a === 'manage') && m.readPermission) perms.add(m.readPermission);
    if (a === 'manage' && m.managePermission) perms.add(m.managePermission);
  }
  return [...perms];
}

function formatDate(iso: string | null) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ── 서브컴포넌트: 체크박스 ────────────────────────────────────────────────

function Checkbox({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
        checked ? 'border-blue bg-blue' : 'border-gray-300 bg-white hover:border-blue/50'
      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      {checked && (
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="2 6 5 9 10 3" />
        </svg>
      )}
    </button>
  );
}

// ── 서브컴포넌트: 역할 드롭다운 ───────────────────────────────────────────

function RoleSelect({
  value, roles, onChange, disabled,
}: {
  value: string;
  roles: { id: string; name: string }[];
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const selected = roles.find(r => r.id === value);

  const handleOpen = () => {
    if (disabled) return;
    if (btnRef.current) setRect(btnRef.current.getBoundingClientRect());
    setOpen(v => !v);
  };

  return (
    <div className="inline-block">
      <button
        ref={btnRef}
        type="button"
        onClick={handleOpen}
        disabled={disabled}
        className={`flex items-center gap-2 rounded-lg border border-gray-200 bg-white pl-4 pr-3 py-2 text-base font-medium text-gray-700 transition-colors ${
          open ? 'border-blue' : ''
        } disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer`}
      >
        <span>{selected?.name ?? '-'}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && rect && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="fixed z-50 overflow-hidden rounded-lg border border-gray-100 bg-white shadow-lg"
            style={{ top: rect.bottom + 4, left: rect.left, minWidth: rect.width }}
          >
            {roles.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => { onChange(r.id); setOpen(false); }}
                className={`flex w-full items-center px-4 py-2.5 text-base font-semibold transition-colors ${
                  value === r.id ? 'bg-lightBlue text-blue' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ── 서브컴포넌트: 메뉴 행 ─────────────────────────────────────────────────

const USERS_SUB_PERMS = [
  { key: 'view',        label: '조회',            desc: '목록·상세·이력보기' },
  { key: 'privateInfo', label: '개인정보 원문보기', desc: '볼 때마다 감사 로그에 기록' },
  { key: 'suspend',     label: '정지·해제',        desc: undefined },
  { key: 'forceLogout', label: '강제 로그아웃',    desc: undefined },
  { key: 'point',       label: '포인트 지급·차감', desc: undefined },
  { key: 'roleAssign',  label: '역할 부여',        desc: undefined },
];

function MenuRow({
  menu, pendingAccess, onChange, disabled, depth = 0,
}: {
  menu: MenuTreeItem;
  pendingAccess: Record<number, AccessLevel>;
  onChange: (id: number, val: AccessLevel) => void;
  disabled: boolean;
  depth?: number;
}) {
  const [usersExpanded, setUsersExpanded] = useState(false);
  const [subPerms, setSubPerms] = useState<Record<string, boolean>>({
    view: true, privateInfo: false, suspend: true, forceLogout: false, point: false, roleAssign: false,
  });

  const access = pendingAccess[menu.id] ?? 'none';
  const isChecked = access !== 'none';
  const isUsers = menu.code === 'users';

  const handleCheck = () => {
    if (disabled) return;
    onChange(menu.id, isChecked ? 'none' : (menu.managePermission ? 'manage' : 'read'));
  };

  return (
    <div>
      <div
        onClick={() => isUsers && setUsersExpanded(v => !v)}
        className={`flex items-center gap-3 rounded-lg px-7 py-4 bg-gray-50 hover:bg-gray-100 ${depth > 0 ? 'ml-5 border-l-2 border-gray-200 pl-7' : ''} ${isUsers ? 'cursor-pointer' : ''}`}
      >
        {isUsers ? (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            className={`shrink-0 transition-transform ${isChecked ? 'text-gray-400' : 'text-gray-300'} ${usersExpanded ? 'rotate-180' : ''}`}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        ) : (
          <span className="w-[13px] shrink-0" />
        )}
        <div onClick={e => e.stopPropagation()}>
          <Checkbox checked={isChecked} onChange={handleCheck} disabled={disabled} />
        </div>
        <span className={`font-semibold text-gray-700 ${depth > 0 ? 'text-sm' : 'text-base'}`}>
          {menu.name}
        </span>
        {isUsers && isChecked && (
          <span className="ml-1.5 text-sm text-gray-400">
            {Object.values(subPerms).filter(Boolean).length} / {USERS_SUB_PERMS.length}
          </span>
        )}
      </div>

      {isUsers && (
        <div className={`grid transition-all duration-300 ease-in-out ${usersExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="overflow-hidden">
        <div className="ml-5 mt-0.5 space-y-0.5 pl-3">
          {USERS_SUB_PERMS.map(item => (
            <div key={item.key} className="flex items-center gap-3 rounded-lg px-7 py-2 hover:bg-gray-50">
              <Checkbox
                checked={subPerms[item.key]}
                onChange={() => setSubPerms(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                disabled={disabled}
              />
              <div>
                <p className="text-base font-semibold text-gray-600">{item.label}</p>
                {item.desc && <p className="text-sm text-gray-400">{item.desc}</p>}
              </div>
            </div>
          ))}
        </div>
          </div>
        </div>
      )}

      {menu.children.length > 0 && (
        <div className="mt-0.5 space-y-0.5">
          {menu.children.map(child => (
            <MenuRow
              key={child.id}
              menu={child}
              pendingAccess={pendingAccess}
              onChange={onChange}
              disabled={disabled}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── 서브컴포넌트: 메뉴 추가 모달 ───────────────────────────────────────────

function AddMenuModal({
  menus,
  onClose,
}: {
  menus: MenuTreeItem[];
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [selectedParentId, setSelectedParentId] = useState<number | null>(null);
  const [selectedSubPerm, setSelectedSubPerm] = useState<string | null>(null);

  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const toggleExpand = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds(prev => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  const handleConfirm = () => {
    if (!name.trim() || !path.trim()) return;
    // TODO: API 연동
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-[520px] max-h-[85vh] flex flex-col rounded-xl bg-white shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-6 py-5">
          <h2 className="text-lg font-bold text-gray-900">메뉴 추가</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* 본문 */}
        <div className="px-6 py-5 space-y-5">
          {/* 메뉴명 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">
              메뉴명 <span className="text-red">*</span>
            </label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="메뉴명을 입력하세요"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2.5 text-base focus:border-blue focus:outline-none"
            />
          </div>

          {/* 경로 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">
              경로 <span className="text-red">*</span>
            </label>
            <input
              value={path}
              onChange={e => setPath(e.target.value)}
              placeholder="/path/to/menu"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2.5 text-base focus:border-blue focus:outline-none"
            />
          </div>

          {/* 상위 메뉴 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">상위 메뉴</label>
            <div className="rounded-md border border-gray-100 bg-white overflow-hidden">
              <div className="max-h-[260px] overflow-y-auto">
              {/* 없음 */}
              <div className="p-1.5 pb-0">
                <div
                  onClick={() => { setSelectedParentId(null); setSelectedSubPerm(null); }}
                  className={`flex items-center gap-2 rounded-md px-4 py-2.5 cursor-pointer transition-colors ${
                    selectedParentId === null ? 'bg-lightBlue' : 'hover:bg-gray-50'
                  }`}
                >
                  <span className="w-3 shrink-0" />
                  <span className={`text-base font-semibold ${selectedParentId === null ? 'text-blue' : 'text-gray-500'}`}>
                    없음 (최상위 메뉴)
                  </span>
                </div>
              </div>
              {/* 메뉴 목록 (트리) */}
              <div className="p-1.5 space-y-0.5">
              {menus.map(m => {
                const isUsersMenu = m.code === 'users';
                const hasExpandable = m.children.length > 0 || isUsersMenu;
                const isSelected = selectedParentId === m.id;
                return (
                <div key={m.id}>
                  <div
                    onClick={() => {
                      setSelectedParentId(m.id);
                      setSelectedSubPerm(null);
                      if (hasExpandable) setExpandedIds(prev => { const s = new Set(prev); s.has(m.id) ? s.delete(m.id) : s.add(m.id); return s; });
                    }}
                    className={`flex items-center gap-2 rounded-md px-4 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-lightBlue' : 'hover:bg-gray-50'
                    }`}
                  >
                    {hasExpandable ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                        className={`shrink-0 transition-transform ${isSelected ? 'text-blue' : 'text-gray-400'} ${expandedIds.has(m.id) ? 'rotate-180' : ''}`}>
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    ) : (
                      <span className="w-3 shrink-0" />
                    )}
                    <span className={`text-base font-semibold ${isSelected ? 'text-blue' : 'text-gray-700'}`}>
                      {m.name}
                    </span>
                  </div>
                  {/* 자식 메뉴 */}
                  <div className={`grid transition-all duration-200 ease-in-out ${expandedIds.has(m.id) ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                    <div className="overflow-hidden">
                      <div className="ml-4 mt-0.5 space-y-0.5">
                      {m.children.map(child => (
                        <div
                          key={child.id}
                          onClick={e => { e.stopPropagation(); setSelectedParentId(child.id); setSelectedSubPerm(null); }}
                          className={`flex items-center gap-2 rounded-md px-4 py-2 cursor-pointer transition-colors ${
                            selectedParentId === child.id ? 'bg-lightBlue' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span className={`text-sm font-semibold ${selectedParentId === child.id ? 'text-blue' : 'text-gray-600'}`}>
                            {child.name}
                          </span>
                        </div>
                      ))}
                      {isUsersMenu && USERS_SUB_PERMS.map(item => (
                        <div
                          key={item.key}
                          onClick={e => { e.stopPropagation(); setSelectedParentId(m.id); setSelectedSubPerm(item.key); }}
                          className={`flex items-center gap-2 rounded-md px-4 py-2 cursor-pointer transition-colors ${
                            selectedSubPerm === item.key ? 'bg-lightBlue' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span className={`text-base font-semibold ${selectedSubPerm === item.key ? 'text-blue' : 'text-gray-600'}`}>
                            {item.label}
                          </span>
                        </div>
                      ))}
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
              </div>
            </div>
            </div>
          </div>
        </div>

        {/* 버튼 */}
        <div className="flex justify-end gap-2 px-6 py-4">
          <button onClick={onClose}
            className="rounded-md bg-gray-100 px-5 py-2.5 text-base font-semibold text-gray-600 hover:bg-gray-200">
            취소
          </button>
          <button onClick={handleConfirm} disabled={!name.trim() || !path.trim()}
            className="rounded-md bg-blue px-5 py-2.5 text-base font-semibold text-white hover:opacity-90 disabled:opacity-50">
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 서브컴포넌트: 역할 관리 모달 ───────────────────────────────────────────

function RoleManageModal({
  roles,
  allAdmins,
  onClose,
  onRefresh,
}: {
  roles: AdminRole[];
  allAdmins: AdminAccount[];
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const adminCountFor = (code: string) => allAdmins.filter(a => a.role?.code === code).length;

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setLoading(true);
    setError('');
    try {
      const code = newName.trim().toUpperCase().replace(/\s+/g, '_');
      await createRoleApi({ code, name: newName.trim(), permissions: [] });
      setNewName('');
      onRefresh();
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!editName.trim()) return;
    setLoading(true);
    setError('');
    try {
      await updateRoleApi(id, { name: editName.trim() });
      setEditId(null);
      onRefresh();
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`"${name}" 역할을 삭제할까요?`)) return;
    setLoading(true);
    setError('');
    try {
      await deleteRoleApi(id);
      onRefresh();
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-[480px] max-h-[85vh] flex flex-col rounded-xl bg-white shadow-2xl">

        {/* 헤더 */}
        <div className="px-6 pt-6 pb-4">
          <h2 className="text-lg font-bold text-gray-900">역할 관리</h2>
          <p className="mt-1 text-sm text-gray-400">관리자가 남아 있는 역할은 삭제할 수 없어요. 먼저 다른 역할로 옮겨주세요.</p>
        </div>

        {error && <p className="mx-6 mb-2 rounded-lg bg-red/10 px-3 py-2 text-sm text-red">{error}</p>}

        {/* 역할 목록 */}
        <div className="flex-1 overflow-y-auto px-6 divide-y divide-gray-100">
          {roles.map(role => {
            const isSuper = role.code === 'SUPER_ADMIN';
            const count = adminCountFor(role.code);
            const canRename = !isSuper;
            const canDelete = !isSuper && count === 0;
            return (
              <div key={role.id} className="flex items-center justify-between px-1 py-3">
                {editId === role.id ? (
                  <input
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="flex-1 rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-base focus:border-blue focus:outline-none"
                    autoFocus
                    onKeyDown={e => { if (e.key === 'Enter') handleRename(role.id); if (e.key === 'Escape') setEditId(null); }}
                  />
                ) : (
                  <div>
                    <span className="text-base font-semibold text-gray-800">{role.name}</span>
                    <p className="text-sm text-gray-400">관리자 {count}명</p>
                  </div>
                )}

                <div className="ml-3 flex gap-2 shrink-0">
                  {editId === role.id ? (
                    <>
                      <button onClick={() => handleRename(role.id)} disabled={loading}
                        className="rounded-md bg-blue px-4 py-2 text-base font-semibold text-white hover:opacity-90">
                        저장
                      </button>
                      <button onClick={() => setEditId(null)}
                        className="rounded-md bg-gray-100 px-4 py-2 text-base font-semibold text-gray-600 hover:bg-gray-200">
                        취소
                      </button>
                    </>
                  ) : (
                    <>
                      {canRename && (
                        <button onClick={() => { setEditId(role.id); setEditName(role.name); }}
                          className="rounded-md bg-gray-100 px-4 py-2 text-base font-semibold text-gray-600 hover:bg-gray-200">
                          이름변경
                        </button>
                      )}
                      {canRename && (
                        <button
                          onClick={() => canDelete ? handleDelete(role.id, role.name) : undefined}
                          disabled={!canDelete || loading}
                          className={`rounded-md bg-red/10 px-4 py-2 text-base font-semibold text-red hover:bg-red/20 ${!canDelete ? 'invisible' : ''}`}>
                          삭제
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 역할 추가 */}
        <div className="px-6 pt-4 flex gap-2">
          <input
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="새 역할 이름"
            className="flex-1 rounded-md border border-gray-200 bg-gray-50 px-4 py-2.5 text-base focus:border-blue focus:outline-none"
            onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
          />
          <button onClick={handleCreate} disabled={!newName.trim() || loading}
            className="rounded-md bg-blue px-5 py-2.5 text-base font-semibold text-white hover:opacity-90 disabled:opacity-50">
            추가
          </button>
        </div>

        {/* 닫기 */}
        <div className="px-6 py-4">
          <button onClick={onClose}
            className="w-full rounded-lg bg-gray-100 py-3 text-base font-semibold text-gray-600 hover:bg-gray-200">
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 서브컴포넌트: 관리자 계정 만들기 모달 ─────────────────────────────────

function CreateAdminModal({
  roles,
  defaultRoleId,
  onClose,
  onRefresh,
}: {
  roles: AdminRole[];
  defaultRoleId: string | null;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState(defaultRoleId ?? '');
  const [roleDropOpen, setRoleDropOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tempPassword, setTempPassword] = useState('');

  const selectedRole = roles.find(r => r.id === selectedRoleId);

  const handleCreate = async () => {
    if (!email.trim() || !name.trim() || !selectedRoleId) return;
    setLoading(true);
    setError('');
    try {
      const res = await createAdminAccountApi({ email: email.trim(), name: name.trim(), roleId: Number(selectedRoleId) });
      setTempPassword(res.tempPassword);
      onRefresh();
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (tempPassword) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
        <div className="w-[480px] flex flex-col rounded-xl bg-white shadow-2xl">
          <div className="flex items-center justify-between px-6 py-5">
            <h2 className="text-lg font-bold text-gray-900">계정이 생성됐어요</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div className="px-6 pb-4 space-y-3">
            <p className="text-sm text-gray-500">새 관리자에게 아래 임시 비밀번호를 전달하세요. 로그인 후 변경을 권장해요.</p>
            <div className="flex items-center justify-between rounded-md bg-gray-50 px-4 py-3">
              <span className="font-mono text-base font-semibold text-gray-800">{tempPassword}</span>
              <button onClick={() => navigator.clipboard.writeText(tempPassword)}
                className="text-sm font-semibold text-blue hover:opacity-80">복사</button>
            </div>
          </div>
          <div className="flex gap-3 px-6 py-4">
            <button onClick={onClose}
              className="w-full rounded-lg bg-blue py-3 text-base font-semibold text-white hover:opacity-90">
              확인
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-[480px] flex flex-col rounded-xl bg-white shadow-2xl">

        {/* 헤더 */}
        <div className="flex items-center justify-between px-6 py-5">
          <div>
            <h2 className="text-lg font-bold text-gray-900">관리자 계정만들기</h2>
            <p className="mt-0.5 text-sm text-gray-400">만든 계정은 선택한 역할의 메뉴만 볼 수 있어요.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {error && <p className="mx-6 mb-2 rounded-md bg-red/10 px-3 py-2 text-sm text-red">{error}</p>}

        {/* 폼 */}
        <div className="px-6 pb-4 space-y-5">
          {/* 이메일 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">
              이메일 <span className="text-red">*</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="w-full rounded-md border border-gray-200 bg-gray-50 px-4 py-2.5 text-base focus:border-blue focus:outline-none"
            />
          </div>

          {/* 이름 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">
              이름 <span className="text-red">*</span>
            </label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="이름"
              className="w-full rounded-md border border-gray-200 bg-gray-50 px-4 py-2.5 text-base focus:border-blue focus:outline-none"
            />
          </div>

          {/* 역할 */}
          <div>
            <label className="mb-1.5 block text-base font-semibold text-gray-400">
              역할 <span className="text-red">*</span>
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setRoleDropOpen(v => !v)}
                className={`flex w-full items-center justify-between rounded-md border bg-gray-50 px-4 py-2.5 text-base transition-colors ${
                  roleDropOpen ? 'border-blue' : 'border-gray-200'
                }`}
              >
                <span className={selectedRole ? 'font-semibold text-gray-800' : 'text-gray-400'}>
                  {selectedRole ? selectedRole.name : '역할 선택'}
                </span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  className={`shrink-0 text-gray-400 transition-transform ${roleDropOpen ? 'rotate-180' : ''}`}>
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {roleDropOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setRoleDropOpen(false)} />
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-gray-100 bg-white shadow-lg">
                    {roles.map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => { setSelectedRoleId(r.id); setRoleDropOpen(false); }}
                        className={`flex w-full items-center px-4 py-2.5 text-base font-semibold transition-colors ${
                          selectedRoleId === r.id ? 'bg-lightBlue text-blue' : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 버튼 */}
        <div className="flex gap-3 px-6 py-4">
          <button onClick={onClose}
            className="w-1/3 rounded-md bg-gray-100 py-3 text-base font-semibold text-gray-600 hover:bg-gray-200">
            취소
          </button>
          <button
            onClick={handleCreate}
            disabled={!email.trim() || !name.trim() || !selectedRoleId || loading}
            className="w-2/3 rounded-md bg-blue py-3 text-base font-semibold text-white hover:opacity-90 disabled:opacity-50">
            계정만들기
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 서브컴포넌트: 활동 로그 뷰 ────────────────────────────────────────────

function AuditLogView({ admins }: { admins: AdminAccount[] }) {
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AuditLogDetail | null>(null);

  const adminMap = Object.fromEntries(admins.map(a => [a.idx, a.name]));

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', actor, action, from, to, page],
    queryFn: () => listAuditLogsApi({
      actor: actor ? Number(actor) : undefined,
      action: action || undefined,
      from: from || undefined,
      to: to || undefined,
      page,
      limit: 20,
    }),
  });

  const handleRowClick = async (item: AuditLogItem) => {
    try {
      const d = await getAuditLogApi(item.id);
      setDetail(d);
    } catch { /* ignore */ }
  };

  return (
    <div>
      {/* 필터 */}
      <div className="mb-4 flex flex-wrap gap-3">
        <select
          value={actor}
          onChange={e => { setActor(e.target.value); setPage(1); }}
          className="rounded-xl border border-gray-200 px-3 py-2 text-base focus:border-blue focus:outline-none"
        >
          <option value="">전체 작업자</option>
          {admins.map(a => <option key={a.idx} value={a.idx}>{a.name}</option>)}
        </select>
        <input
          value={action}
          onChange={e => { setAction(e.target.value); setPage(1); }}
          placeholder="작업 종류 (예: user.suspend)"
          className="rounded-xl border border-gray-200 px-3 py-2 text-base focus:border-blue focus:outline-none"
        />
        <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }}
          className="rounded-xl border border-gray-200 px-3 py-2 text-base focus:border-blue focus:outline-none" />
        <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }}
          className="rounded-xl border border-gray-200 px-3 py-2 text-base focus:border-blue focus:outline-none" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
        <table className="w-full text-base">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-500">
              <th className="px-4 py-3 text-left">작업자</th>
              <th className="px-4 py-3 text-left">작업</th>
              <th className="px-4 py-3 text-left">대상</th>
              <th className="px-4 py-3 text-left">일시</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={4} className="py-12 text-center text-base text-gray-400">불러오는 중...</td></tr>
            ) : !data?.items?.length ? (
              <tr><td colSpan={4} className="py-12 text-center text-base text-gray-400">로그가 없습니다.</td></tr>
            ) : (
              data.items.map(item => (
                <tr key={item.id} onClick={() => handleRowClick(item)}
                  className="cursor-pointer border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">
                    {adminMap[String(item.actorIdx)] ?? `#${item.actorIdx}`}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-lightBlue px-2 py-0.5 text-sm font-semibold text-blue">{item.action}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{item.targetType} #{item.targetId}</td>
                  <td className="px-4 py-3 text-gray-400">{formatDate(item.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          {Array.from({ length: data.totalPages }, (_, i) => i + 1).map(p => (
            <button key={p} onClick={() => setPage(p)}
              className={`h-8 w-8 rounded-lg text-sm font-semibold ${
                p === page ? 'bg-blue text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}>
              {p}
            </button>
          ))}
        </div>
      )}

      {/* 상세 모달 */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setDetail(null)}>
          <div className="max-h-[80vh] w-[600px] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">{detail.action}</h3>
              <button onClick={() => setDetail(null)} className="text-gray-400 hover:text-gray-600">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <dl className="space-y-3 text-base">
              <div className="flex gap-3"><dt className="w-20 shrink-0 text-gray-500">작업자</dt><dd>{adminMap[String(detail.actorIdx)] ?? `#${detail.actorIdx}`}</dd></div>
              <div className="flex gap-3"><dt className="w-20 shrink-0 text-gray-500">대상</dt><dd>{detail.targetType} #{detail.targetId}</dd></div>
              <div className="flex gap-3"><dt className="w-20 shrink-0 text-gray-500">일시</dt><dd>{formatDate(detail.createdAt)}</dd></div>
              {detail.ip && <div className="flex gap-3"><dt className="w-20 shrink-0 text-gray-500">IP</dt><dd>{detail.ip}</dd></div>}
            </dl>
            {(detail.before || detail.after) && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-500">변경 전</p>
                  <pre className="max-h-60 overflow-auto rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
                    {JSON.stringify(detail.before, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-500">변경 후</p>
                  <pre className="max-h-60 overflow-auto rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
                    {JSON.stringify(detail.after, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 메인 페이지 ───────────────────────────────────────────────────────────

const AdminRolesPage = () => {
  const { user: currentUser } = useCurrentUser();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'roles' | 'audit'>('roles');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [pendingAccess, setPendingAccess] = useState<Record<number, AccessLevel>>({});
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [inactiveAdmins, setInactiveAdmins] = useState<Set<string>>(new Set());
  const [addMenuModalOpen, setAddMenuModalOpen] = useState(false);

  const { data: roles = [], refetch: refetchRoles } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: listRolesApi,
  });

  const { data: menus = [] } = useQuery({
    queryKey: ['menus-for-role', selectedRoleId],
    queryFn: () => getMenusForRoleApi(selectedRoleId!),
    enabled: !!selectedRoleId,
  });

  const { data: allAdmins = [], refetch: refetchAdmins } = useQuery({
    queryKey: ['admin-admins'],
    queryFn: listAdminsApi,
  });

  // 첫 역할 자동 선택
  useEffect(() => {
    if (roles.length && !selectedRoleId) {
      setSelectedRoleId(roles[0].id);
    }
  }, [roles, selectedRoleId]);

  // 역할 변경 시 pendingAccess 초기화
  useEffect(() => {
    if (!menus.length || !selectedRoleId) return;
    const init: Record<number, AccessLevel> = {};
    for (const m of flattenMenus(menus)) {
      init[m.id] = m.access;
    }
    setPendingAccess(init);
  }, [menus, selectedRoleId]);

  const selectedRole = roles.find(r => r.id === selectedRoleId) ?? null;
  const isSuper = selectedRole?.code === 'SUPER_ADMIN';
  const adminsForRole = allAdmins.filter(a => a.role?.code === selectedRole?.code);

  const handleAccessChange = (id: number, val: AccessLevel) => {
    setPendingAccess(prev => ({ ...prev, [id]: val }));
  };

  const handleSave = async () => {
    if (!selectedRoleId || !menus.length || isSuper) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const permissions = computePermissions(menus, pendingAccess);
      await updateRoleApi(selectedRoleId, { permissions });
      await queryClient.invalidateQueries({ queryKey: ['menus-for-role', selectedRoleId] });
      await queryClient.invalidateQueries({ queryKey: ['admin-menus-me'] });
      setSaveMsg('저장되었습니다.');
      setTimeout(() => setSaveMsg(''), 2000);
    } catch {
      setSaveMsg('저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (admin: AdminAccount, newRoleId: string) => {
    try {
      await updateAdminRoleApi(admin.idx, Number(newRoleId));
      refetchAdmins();
    } catch (e: unknown) {
      alert((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    }
  };

  const handleRemoveAdmin = async (admin: AdminAccount) => {
    if (!confirm(`${admin.name}의 어드민 권한을 해제할까요?`)) return;
    try {
      await removeAdminApi(admin.idx);
      refetchAdmins();
    } catch (e: unknown) {
      alert((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    }
  };

  const isSelf = (admin: AdminAccount) => String(admin.idx) === String(currentUser?.idx);
  const isLastSuper = (admin: AdminAccount) =>
    admin.role?.code === 'SUPER_ADMIN' && allAdmins.filter(a => a.role?.code === 'SUPER_ADMIN').length <= 1;

  return (
    <AdminLayout>
      <div className="flex h-full flex-col p-6">
        {/* 헤더 */}
        <div className="mb-6">
          <h1 className="text-xl font-black text-gray-900">권한 관리</h1>
          <p className="mt-0.5 text-sm text-gray-400">역할마다 쓸 수 있는 메뉴와 할 수 있는 작업을 정하고, 관리자 계정에 역할을 줘요.</p>
        </div>

        <>
            {/* 역할 선택 */}
            <div className="mb-5 rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-lg font-bold text-gray-900">역할</span>
                <button onClick={() => setRoleModalOpen(true)}
                  className="rounded-md bg-gray-100 px-4 py-2 text-base font-semibold text-gray-600 hover:bg-gray-200 transition-colors">
                  역할 관리
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {roles.map(role => (
                  <button key={role.id} onClick={() => setSelectedRoleId(role.id)}
                    className={`flex items-center gap-3 rounded-lg px-5 py-3 min-w-[10rem] transition-all ${
                      selectedRoleId === role.id
                        ? 'bg-gray-900 text-white shadow-md shadow-gray-900/30'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}>
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${
                      selectedRoleId === role.id ? 'bg-blue text-white' : 'bg-blue text-white'
                    }`}>
                      {allAdmins.find(a => a.role?.code === role.code)?.name[0] ?? role.name[0]}
                    </div>
                    <div className="flex flex-col items-start">
                      <span className="text-base font-semibold leading-tight">{role.name}</span>
                      <span className={`text-xs leading-tight ${selectedRoleId === role.id ? 'text-white/70' : 'text-gray-400'}`}>
                        관리자 {allAdmins.filter(a => a.role?.code === role.code).length}명
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* 2열 본문 */}
            <div className="grid grid-cols-[1fr_3fr] gap-5 flex-1 min-h-0">

              {/* 메뉴 패널 */}
              <div className="flex flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-sm overflow-hidden">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">메뉴 권한</h2>
                    <p className="mt-0.5 text-sm text-gray-400">{selectedRole?.name} 역할이 쓸 수 있는 메뉴와 작업</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {saveMsg && (
                      <span className={`text-sm ${saveMsg.includes('오류') ? 'text-red' : 'text-green'}`}>{saveMsg}</span>
                    )}
                    <button
                      onClick={() => setAddMenuModalOpen(true)}
                      className="rounded-md bg-gray-100 px-4 py-2 text-base font-semibold text-gray-600 hover:bg-gray-200 transition-colors">
                      메뉴 추가
                    </button>
                    <button onClick={handleSave} disabled={isSuper || saving}
                      className={`rounded-md px-4 py-2 text-base font-semibold transition-colors ${
                        isSuper || saving
                          ? 'cursor-not-allowed bg-gray-100 text-gray-400'
                          : 'bg-blue text-white hover:opacity-90'
                      }`}>
                      {saving ? '저장 중...' : '저장'}
                    </button>
                  </div>
                </div>

                {isSuper && (
                  <div className="mb-3 rounded-lg bg-gray-100 px-3 py-2.5 text-sm text-gray-500">
                    <p>최고 관리자는 모든 메뉴와 작업을 쓸 수 있어요.</p>
                    <p>이 역할의 권한은 바꿀 수 없어요.</p>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto space-y-1.5">
                  {menus.map(menu => (
                    <MenuRow
                      key={menu.id}
                      menu={menu}
                      pendingAccess={pendingAccess}
                      onChange={handleAccessChange}
                      disabled={isSuper || (menu.code === 'admin-roles' && !isSuper)}
                    />
                  ))}
                </div>
              </div>

              {/* 어드민 패널 */}
              <div className="flex flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-sm self-start">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">관리자 <span className="text-blue">{adminsForRole.length}</span>명</h2>
                    <p className="mt-0.5 text-sm text-gray-400">
                      {selectedRole?.name} 역할을 가진 관리자 계정
                    </p>
                  </div>
                  <button onClick={() => setAssignModalOpen(true)}
                    className="rounded-md bg-blue px-4 py-2 text-base font-semibold text-white hover:opacity-90">
                    + 계정 만들기
                  </button>
                </div>

                {adminsForRole.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mb-2 opacity-30">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    <p className="text-base">이 역할의 관리자가 없습니다.</p>
                  </div>
                ) : (
                  <div className="overflow-hidden">
                    <table className="w-full text-base">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="px-4 py-2.5 text-left text-base font-semibold text-gray-400">관리자</th>
                          <th className="px-4 py-2.5 text-left text-base font-semibold text-gray-400">역할</th>
                          <th className="px-4 py-2.5 text-left text-base font-semibold text-gray-400">상태</th>
                          <th className="px-4 py-2.5 text-left text-base font-semibold text-gray-400">최근 로그인</th>
                          <th className="px-4 py-2.5 text-left text-base font-semibold text-gray-400">작업</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminsForRole.map(admin => {
                          const self = isSelf(admin);
                          const lastSuper = isLastSuper(admin);
                          const locked = self || lastSuper;
                          const inactive = inactiveAdmins.has(admin.idx);
                          return (
                            <tr key={admin.idx} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                              <td className="px-4 py-3">
                                <div>
                                  <p className="text-base font-semibold text-gray-800 leading-tight">{admin.name}</p>
                                  <p className="text-sm text-gray-400 leading-tight">{admin.email}</p>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <RoleSelect
                                  value={admin.role?.id ?? ''}
                                  roles={roles}
                                  onChange={id => handleRoleChange(admin, id)}
                                  disabled={locked}
                                />
                              </td>
                              <td className="px-4 py-3">
                                {inactive ? (
                                  <span className="flex items-center gap-1.5 text-base text-gray-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />비활성
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1.5 text-base text-green">
                                    <span className="h-1.5 w-1.5 rounded-full bg-green" />활성
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-base text-gray-400 whitespace-nowrap">
                                {formatDate(admin.lastLoginAt)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex gap-1.5">
                                  <button
                                    disabled={locked}
                                    className="rounded-md bg-lightBlue px-4 py-2 text-base font-semibold text-blue hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                                  >
                                    역할변경
                                  </button>
                                  {inactive ? (
                                    <button
                                      onClick={() => setInactiveAdmins(prev => { const s = new Set(prev); s.delete(admin.idx); return s; })}
                                      disabled={locked}
                                      className="rounded-md bg-green/10 px-4 py-2 text-base font-semibold text-green hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                                    >
                                      활성화
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => !locked && setInactiveAdmins(prev => new Set(prev).add(admin.idx))}
                                      disabled={locked}
                                      title={self ? '내 계정은 바꿀 수 없음' : lastSuper ? '마지막 SUPER_ADMIN' : ''}
                                      className="rounded-md bg-red/10 px-4 py-2 text-base font-semibold text-red hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                                    >
                                      비활성화
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
        </>
      </div>

      {roleModalOpen && (
        <RoleManageModal
          roles={roles}
          allAdmins={allAdmins}
          onClose={() => setRoleModalOpen(false)}
          onRefresh={() => refetchRoles()}
        />
      )}
      {assignModalOpen && (
        <CreateAdminModal
          roles={roles}
          defaultRoleId={selectedRoleId}
          onClose={() => setAssignModalOpen(false)}
          onRefresh={() => refetchAdmins()}
        />
      )}
      {addMenuModalOpen && (
        <AddMenuModal
          menus={menus}
          onClose={() => setAddMenuModalOpen(false)}
        />
      )}
    </AdminLayout>
  );
};

export default AdminRolesPage;
