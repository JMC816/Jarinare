/**
 * @role: pages — 어드민 역할·권한 관리
 * @rule: 레이아웃 조합 + 역할·메뉴·어드민·활동로그 관리 UI
 */
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext, DragOverlay, type DragEndEvent, type DragMoveEvent, type DragStartEvent,
  type DropAnimation, PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable } from '@dnd-kit/sortable';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import { useCurrentUser } from '@/features/Auth/hooks/useCurrentUser';
import {
  listRolesApi, createRoleApi, updateRoleApi, deleteRoleApi,
  listAdminsApi, updateAdminRoleApi, createAdminAccountApi, setAdminStatusApi,
  type AdminRole, type AdminAccount,
} from '@/features/Admin/Roles/api/adminRolesApi';
import {
  getMenusForRoleApi, createMenuApi, updateMenuApi, type MenuTreeItem, type AccessLevel,
} from '@/features/Admin/Roles/api/adminMenusApi';
import { ADMIN_ICON_MAP } from '@/shared/constants/adminIcons';

// ── 유틸 ─────────────────────────────────────────────────────────────────────

function flattenMenus(items: MenuTreeItem[]): MenuTreeItem[] {
  return items.flatMap(m => [m, ...flattenMenus(m.children)]);
}


function computePermissions(menus: MenuTreeItem[], access: Record<number, AccessLevel>): string[] {
  const perms = new Set<string>();
  for (const m of flattenMenus(menus)) {
    if ((access[m.id] ?? 'none') !== 'none' && m.readPermission) perms.add(m.readPermission);
  }
  return [...perms];
}

// ── 메뉴 트리 드래그 유틸 (평탄화 → 이동 → 재구성) ───────────────────────────

/** 하위 메뉴 한 단계 들여쓰기(px). 드래그 가로 이동량을 깊이로 환산할 때도 사용 */
const MENU_INDENT = 25;

type FlatMenu = { menu: MenuTreeItem; depth: number; parentId: number | null };

/** 화면에 보이는 순서대로 평탄화. 접힌 메뉴·드래그 중인 메뉴의 하위는 제외 */
function flattenVisible(
  items: MenuTreeItem[], expanded: Set<number>, hideChildrenOf: number | null,
  depth = 0, parentId: number | null = null,
): FlatMenu[] {
  return items.flatMap(menu => [
    { menu, depth, parentId },
    ...(expanded.has(menu.id) && menu.id !== hideChildrenOf
      ? flattenVisible(menu.children, expanded, hideChildrenOf, depth + 1, menu.id)
      : []),
  ]);
}

/** 왼쪽으로 이만큼(px) 끌면 "상위로 빼기" 의도로 봄 */
const NEST_INTENT_PX = 20;
/** 상위 메뉴 행 높이 중 가운데 이 비율 구간에 겹치면 "하위로 넣기" (위·아래 가장자리는 사이에 끼우기) */
const NEST_ZONE_EDGE = 0.25;

type DropPlan =
  | { kind: 'nest'; targetId: number }
  | { kind: 'insert'; index: number; depth: number; parentId: number | null };

/**
 * 드래그 위치(포인터 y, 드래그 시작 시 측정한 행 위치 기준)로 놓을 결과를 계산
 * - 상위 메뉴 행 가운데에 겹치면: 그 메뉴의 하위로 넣기
 * - 그 외: 행 사이에 끼우기. 하위 메뉴들 사이면 하위, 상위 메뉴들 사이면 상위.
 *   왼쪽으로 끌면 하위 메뉴들 사이에서도 상위로 빠짐 (그 그룹 바로 뒤에 배치)
 * index 는 드래그 중인 메뉴를 뺀 목록 기준
 */
function planDrop(
  flat: FlatMenu[], activeId: number, rects: Map<number, DOMRect>, y: number, offsetX: number,
): DropPlan | null {
  const active = flat.find(f => f.menu.id === activeId);
  if (!active) return null;
  const rest = flat.filter(f => f.menu.id !== activeId);
  // 하위 메뉴를 가진 메뉴는 다른 메뉴 밑으로 넣지 않음 (2단계 초과 방지)
  const canNest = active.menu.children.length === 0;

  if (canNest) {
    for (const f of rest) {
      const r = rects.get(f.menu.id);
      if (!r || f.depth !== 0) continue;
      const edge = r.height * NEST_ZONE_EDGE;
      if (y >= r.top + edge && y <= r.bottom - edge) return { kind: 'nest', targetId: f.menu.id };
    }
  }

  let index = rest.findIndex(f => {
    const r = rects.get(f.menu.id);
    return !!r && y < r.top + r.height / 2;
  });
  if (index === -1) index = rest.length;
  const prev = rest[index - 1];
  const next = rest[index];

  let depth: number;
  if (!prev || !canNest || offsetX <= -NEST_INTENT_PX) depth = 0;
  else if (next?.depth === 1) depth = 1;
  else depth = prev.depth === 1 && prev.parentId === active.parentId ? 1 : 0;

  const parentId = depth > 0 && prev ? (prev.depth > 0 ? prev.parentId : prev.menu.id) : null;
  if (depth === 0) {
    while (index < rest.length && rest[index].depth > 0) index++;
  }
  return { kind: 'insert', index, depth, parentId };
}

/** 드롭 계획을 평탄화 목록에 적용 → 새 평탄화 목록 + 새 상위 메뉴 id */
function applyDrop(flat: FlatMenu[], activeId: number, plan: DropPlan) {
  const active = flat.find(f => f.menu.id === activeId)!;
  const rest = flat.filter(f => f.menu.id !== activeId);
  if (plan.kind === 'nest') {
    // 대상 메뉴의 (보이는) 하위 메뉴들 맨 뒤에 넣기
    let at = rest.findIndex(f => f.menu.id === plan.targetId) + 1;
    while (at < rest.length && rest[at].depth > 0) at++;
    rest.splice(at, 0, { ...active, depth: 1, parentId: plan.targetId });
    return { flat: rest, parentId: plan.targetId as number | null };
  }
  rest.splice(plan.index, 0, { ...active, depth: plan.depth, parentId: plan.parentId });
  return { flat: rest, parentId: plan.parentId };
}

/** 평탄화 목록 → 트리. 화면에 안 보이던(접힌) 하위 메뉴는 원래 자리 그대로 유지 */
function buildTreeFromFlat(flat: FlatMenu[], expanded: Set<number>, hideChildrenOf: number | null): MenuTreeItem[] {
  const nodes = new Map<number, MenuTreeItem>();
  const roots: MenuTreeItem[] = [];
  for (const { menu, parentId } of flat) {
    const childrenHidden = !expanded.has(menu.id) || menu.id === hideChildrenOf;
    const node: MenuTreeItem = { ...menu, children: childrenHidden ? [...menu.children] : [] };
    nodes.set(menu.id, node);
    const parent = parentId !== null ? nodes.get(parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

/** menuOrder(상위·하위 전체 id 순서)로 트리 정렬. 목록에 없는 메뉴는 뒤로 */
function sortTreeByOrder(items: MenuTreeItem[], order: number[]): MenuTreeItem[] {
  const orderMap = new Map(order.map((id, i) => [id, i]));
  const sortLevel = (list: MenuTreeItem[]): MenuTreeItem[] =>
    [...list]
      .sort((a, b) => (orderMap.get(a.id) ?? Infinity) - (orderMap.get(b.id) ?? Infinity))
      .map(m => ({ ...m, children: sortLevel(m.children) }));
  return sortLevel(items);
}


function formatDate(iso: string | null) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ── 서브컴포넌트: 아이콘 선택기 ──────────────────────────────────────────

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [search, setSearch] = useState('');
  const filtered = Object.keys(ADMIN_ICON_MAP).filter(name =>
    !search || name.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div className="space-y-2">
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="아이콘 검색..."
        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-base focus:border-blue focus:outline-none"
      />
      <div className="rounded-lg border border-gray-200 bg-gray-50">
        <div className="max-h-[150px] overflow-y-auto p-2">
          <div className="grid grid-cols-8 gap-1">
            <button type="button" onClick={() => onChange('')} title="없음"
              className={`flex flex-col items-center gap-0.5 rounded-md p-1.5 transition-colors hover:bg-gray-100 ${!value ? 'bg-white shadow-sm ring-1 ring-blue/30' : ''}`}>
              <div className="flex h-[18px] w-[18px] items-center justify-center rounded border border-dashed border-gray-300">
                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </div>
              <span className="text-[8px] text-gray-400">없음</span>
            </button>
            {filtered.map(name => {
              const Icon = ADMIN_ICON_MAP[name];
              const selected = value === name;
              return (
                <button key={name} type="button" onClick={() => onChange(name)} title={name}
                  className={`flex flex-col items-center gap-0.5 rounded-md p-1.5 transition-colors hover:bg-white ${selected ? 'bg-white shadow-sm ring-1 ring-blue/30' : ''}`}>
                  <Icon width={18} height={18} strokeWidth={2} className={selected ? 'text-blue' : 'text-gray-500'} />
                  <span className={`max-w-full truncate text-[8px] ${selected ? 'text-blue' : 'text-gray-400'}`}>{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 서브컴포넌트: 메뉴 추가 모달 ───────────────────────────────────────────

function AddMenuModal({
  menus,
  defaultParentId,
  onClose,
  onRefresh,
}: {
  menus: MenuTreeItem[];
  defaultParentId: number | null;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [icon, setIcon] = useState('');
  const [selectedParentId, setSelectedParentId] = useState<number | null>(defaultParentId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (!name.trim() || !path.trim()) return;
    setLoading(true);
    setError('');
    try {
      await createMenuApi({
        name: name.trim(),
        path: path.trim(),
        ...(icon.trim() && { icon: icon.trim() }),
        ...(selectedParentId !== null && { parentId: selectedParentId }),
      });
      onRefresh();
      onClose();
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-[520px] flex flex-col rounded-xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-6 py-5">
          <h2 className="text-lg font-bold text-gray-900">메뉴 추가</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {error && <p className="mx-6 mb-2 rounded-md bg-red/10 px-3 py-2 text-sm text-red">{error}</p>}

        <div className="px-6 pb-2 space-y-4">
          {/* 메뉴명 + 경로 */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="mb-1.5 block text-sm font-semibold text-gray-400">
                메뉴명 <span className="text-red">*</span>
              </label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="예: 통계"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-base focus:border-blue focus:outline-none"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1.5 block text-sm font-semibold text-gray-400">
                경로 <span className="text-red">*</span>
              </label>
              <input
                value={path}
                onChange={e => setPath(e.target.value)}
                placeholder="예: /admin/stats"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-base focus:border-blue focus:outline-none"
              />
            </div>
          </div>

          {/* 아이콘 선택 */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-gray-400">아이콘</label>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          {/* 상위 메뉴 */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-gray-400">상위 메뉴</label>
            <div className="rounded-lg border border-gray-200 bg-gray-50 overflow-hidden">
              <div
                onClick={() => setSelectedParentId(null)}
                className={`flex items-center gap-2 px-4 py-2.5 cursor-pointer transition-colors border-b border-gray-100 ${
                  selectedParentId === null ? 'bg-lightBlue' : 'hover:bg-gray-100'
                }`}
              >
                <span className={`text-base font-semibold ${selectedParentId === null ? 'text-blue' : 'text-gray-500'}`}>
                  없음 (최상위 메뉴)
                </span>
              </div>
              <div className="max-h-[160px] overflow-y-auto p-1.5 space-y-0.5">
                {menus.map(m => (
                  <div
                    key={m.id}
                    onClick={() => setSelectedParentId(m.id)}
                    className={`flex items-center gap-2 rounded-md px-4 py-2.5 cursor-pointer transition-colors ${
                      selectedParentId === m.id ? 'bg-lightBlue' : 'hover:bg-gray-100'
                    }`}
                  >
                    <span className={`text-base font-semibold ${selectedParentId === m.id ? 'text-blue' : 'text-gray-700'}`}>
                      {m.name}
                    </span>
                  </div>
                ))}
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
          <button onClick={handleConfirm} disabled={!name.trim() || !path.trim() || loading}
            className="rounded-md bg-blue px-5 py-2.5 text-base font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {loading ? '추가 중...' : '확인'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 서브컴포넌트: 메뉴 수정 모달 ───────────────────────────────────────────

function findParentId(menus: MenuTreeItem[], targetId: number): number | null {
  for (const m of menus) {
    if (m.children.some(c => c.id === targetId)) return m.id;
    const found = findParentId(m.children, targetId);
    if (found !== null) return found;
  }
  return null;
}

type PendingMenuEdit = { name: string; path: string; icon: string | null; parentId: number | null };

function EditMenuModal({
  menu,
  menus,
  onClose,
  onConfirm,
}: {
  menu: MenuTreeItem;
  menus: MenuTreeItem[];
  onClose: () => void;
  onConfirm: (id: number, dto: PendingMenuEdit) => void;
}) {
  const [name, setName] = useState(menu.name);
  const [path, setPath] = useState(menu.path);
  const [icon, setIcon] = useState(menu.icon ?? '');
  const [selectedParentId, setSelectedParentId] = useState<number | null>(() => findParentId(menus, menu.id));

  const handleConfirm = () => {
    if (!name.trim() || !path.trim()) return;
    onConfirm(menu.id, {
      name: name.trim(),
      path: path.trim(),
      icon: icon || null,
      parentId: selectedParentId,
    });
    onClose();
  };

  const parentCandidates = menus.filter(m => m.id !== menu.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-[520px] flex flex-col rounded-xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-6 py-5">
          <h2 className="text-lg font-bold text-gray-900">메뉴 수정</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="px-6 pb-2 space-y-4">
          {/* 메뉴명 + 경로 */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="mb-1.5 block text-sm font-semibold text-gray-400">
                메뉴명 <span className="text-red">*</span>
              </label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="예: 통계"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-base focus:border-blue focus:outline-none"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1.5 block text-sm font-semibold text-gray-400">
                경로 <span className="text-red">*</span>
              </label>
              <input
                value={path}
                onChange={e => setPath(e.target.value)}
                placeholder="예: /admin/stats"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-base focus:border-blue focus:outline-none"
              />
            </div>
          </div>

          {/* 아이콘 선택 */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-gray-400">아이콘</label>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          {/* 상위 메뉴 */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-gray-400">상위 메뉴</label>
            <div className="rounded-lg border border-gray-200 bg-gray-50 overflow-hidden">
              <div
                onClick={() => setSelectedParentId(null)}
                className={`flex items-center gap-2 px-4 py-2.5 cursor-pointer transition-colors border-b border-gray-100 ${
                  selectedParentId === null ? 'bg-lightBlue' : 'hover:bg-gray-100'
                }`}
              >
                <span className={`text-base font-semibold ${selectedParentId === null ? 'text-blue' : 'text-gray-500'}`}>
                  없음 (최상위 메뉴)
                </span>
              </div>
              <div className="max-h-[160px] overflow-y-auto p-1.5 space-y-0.5">
                {parentCandidates.map(m => (
                  <div
                    key={m.id}
                    onClick={() => setSelectedParentId(m.id)}
                    className={`flex items-center gap-2 rounded-md px-4 py-2.5 cursor-pointer transition-colors ${
                      selectedParentId === m.id ? 'bg-lightBlue' : 'hover:bg-gray-100'
                    }`}
                  >
                    <span className={`text-base font-semibold ${selectedParentId === m.id ? 'text-blue' : 'text-gray-700'}`}>
                      {m.name}
                    </span>
                  </div>
                ))}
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

function MenuRow({
  menu, pendingAccess, onChange, disabled, depth = 0, expanded, onToggle, onEdit, nestTarget,
}: {
  menu: MenuTreeItem;
  pendingAccess: Record<number, AccessLevel>;
  onChange: (id: number, val: AccessLevel) => void;
  disabled: boolean;
  depth?: number;
  expanded: boolean;
  onToggle: () => void;
  onEdit?: (menu: MenuTreeItem) => void;
  /** 드래그 중인 메뉴가 겹쳐서 이 메뉴의 하위로 들어갈 예정 */
  nestTarget?: boolean;
}) {
  const isChecked = (pendingAccess[menu.id] ?? 'none') !== 'none';
  const hasChildren = menu.children.length > 0;
  const isChild = depth > 0;

  const handleCheck = () => {
    if (disabled) return;
    onChange(menu.id, isChecked ? 'none' : 'read');
  };

  return (
    <div
      onClick={() => onEdit?.(menu)}
      // 하위 메뉴: 배경 없이 낮은 행 + 상위 메뉴의 화살표 열에서 └ 로 이어지도록 들여쓰기
      style={isChild ? { paddingLeft: 12 + (depth - 1) * MENU_INDENT } : undefined}
      className={`flex items-center gap-3 rounded-lg transition-[background-color,box-shadow] duration-200 ease-out
        ${isChild ? 'py-2.5 pr-3 hover:bg-gray-50' : 'px-3 py-4 hover:bg-gray-100'}
        ${nestTarget ? 'bg-lightBlue/50 ring-2 ring-inset ring-blue/30'
          : !isChild ? 'bg-gray-50' : ''}`}
    >
      {!isChild ? (
        <span className="shrink-0 text-gray-300">
          <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor">
            <circle cx="7" cy="5" r="1.5" /><circle cx="13" cy="5" r="1.5" />
            <circle cx="7" cy="10" r="1.5" /><circle cx="13" cy="10" r="1.5" />
            <circle cx="7" cy="15" r="1.5" /><circle cx="13" cy="15" r="1.5" />
          </svg>
        </span>
      ) : (
        <span className="w-[14px] shrink-0" />
      )}

      {hasChildren ? (
        <span
          onClick={e => { e.stopPropagation(); onToggle(); }}
          onPointerDown={e => e.stopPropagation()}
          className="shrink-0 cursor-pointer"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            className={`transition-transform ${isChecked ? 'text-gray-400' : 'text-gray-300'} ${expanded ? 'rotate-180' : ''}`}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      ) : isChild ? (
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
          className="shrink-0 text-gray-300">
          <path d="M3 1v6.5a2 2 0 0 0 2 2h6" />
        </svg>
      ) : (
        <span className="w-[13px] shrink-0" />
      )}

      <div onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
        <Checkbox checked={isChecked} onChange={handleCheck} disabled={disabled} />
      </div>

      {(() => {
        const Icon = menu.icon ? ADMIN_ICON_MAP[menu.icon] : null;
        return Icon
          ? <Icon width={16} height={16} strokeWidth={2} className="shrink-0 text-gray-400" />
          : <span className="w-4 shrink-0" />;
      })()}

      <span className={`flex-1 ${isChild ? 'text-sm font-medium text-gray-600' : 'text-base font-semibold text-gray-700'}`}>
        {menu.name}
        {hasChildren && isChecked && (
          <span className="ml-1.5 text-sm font-normal text-gray-400">
            {menu.children.filter(c => (pendingAccess[c.id] ?? 'none') !== 'none').length}/{menu.children.length}
          </span>
        )}
      </span>

    </div>
  );
}

// ── 서브컴포넌트: 역할별 권한 드래그 행 래퍼 ─────────────────────────────
// 상위·하위 메뉴 모두 한 목록에서 드래그 → 순서 변경 / 하위로 넣기 / 상위로 빼기

function SortableMenuRow({
  registerEl, ...props
}: React.ComponentProps<typeof MenuRow> & { registerEl: (el: HTMLElement | null) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({ id: props.menu.id });
  return (
    <div
      ref={el => { setNodeRef(el); registerEl(el); }}
      // 드래그 중에는 원래 자리를 흐리게 남기고, 실제로 움직이는 건 DragOverlay
      className={`transition-opacity duration-200 ${isDragging ? 'opacity-30' : 'opacity-100'}`}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      {...attributes}
      {...(listeners as React.HTMLAttributes<HTMLDivElement>)}
    >
      <MenuRow {...props} />
    </div>
  );
}

/** 놓았을 때 끌던 메뉴가 새 자리로 미끄러져 들어가는 애니메이션 */
const MENU_DROP_ANIMATION: DropAnimation = { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' };

// ─────────────────────────────────────────────────────────────────────────────

// ── 서브컴포넌트: 저장 결과 모달 ──────────────────────────────────────────

function SaveResultModal({ ok, msg, onClose }: { ok: boolean; msg: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex w-[320px] animate-fade-up flex-col items-center rounded-2xl bg-white px-8 pb-8 pt-7 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="animate-bounce-in">
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
            {ok ? (
              <>
                <circle cx="32" cy="32" r="28" fill="#E7F2FD" />
                <polyline points="20,32 28,41 44,22" stroke="#0062FF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </>
            ) : (
              <>
                <circle cx="32" cy="32" r="28" fill="#FEE1DF" />
                <line x1="22" y1="22" x2="42" y2="42" stroke="#EA4335" strokeWidth="3.5" strokeLinecap="round" />
                <line x1="42" y1="22" x2="22" y2="42" stroke="#EA4335" strokeWidth="3.5" strokeLinecap="round" />
              </>
            )}
          </svg>
        </div>
        <span className="mt-4 animate-fade-up text-base font-bold text-gray-800">{msg}</span>
        <button
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-gray-100 py-3 text-base font-semibold text-gray-600 transition-colors hover:bg-gray-200"
        >
          확인
        </button>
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

// ── 메인 페이지 ───────────────────────────────────────────────────────────

const AdminRolesPage = () => {
  const { user: currentUser } = useCurrentUser();
  const queryClient = useQueryClient();
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [pendingAccess, setPendingAccess] = useState<Record<number, AccessLevel>>({});
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const initializedRoleRef = useRef<string | null>(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [addMenuParentId, setAddMenuParentId] = useState<number | null>(null);
  const [addMenuModalOpen, setAddMenuModalOpen] = useState(false);
  const [editMenuTarget, setEditMenuTarget] = useState<MenuTreeItem | null>(null);
  const [pendingMenuEdits, setPendingMenuEdits] = useState<Record<number, PendingMenuEdit>>({});
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [localMenus, setLocalMenus] = useState<MenuTreeItem[]>([]);
  const [expandedMenuIds, setExpandedMenuIds] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState<{ activeId: number; startY: number; pointerY: number; offsetX: number } | null>(null);
  const menuRowEls = useRef(new Map<number, HTMLElement>());
  const menuRowRects = useRef(new Map<number, DOMRect>());
  const menuListRef = useRef<HTMLDivElement>(null);
  const menuListOffset = useRef(0);
  /** 표시선이 사라질 때 맨 위로 튀지 않도록 마지막 위치 기억 */
  const lastInsertLineY = useRef(0);
  const [pendingRoleIds, setPendingRoleIds] = useState<Record<string, string>>({});
  const [roleChangeErrors, setRoleChangeErrors] = useState<Record<string, string>>({});
  const [statusErrors, setStatusErrors] = useState<Record<string, string>>({});

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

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

  // 첫 역할 자동 선택 (세션 내 마지막 선택 역할 복원)
  useEffect(() => {
    if (roles.length && !selectedRoleId) {
      const saved = sessionStorage.getItem('admin-roles-selected');
      const restored = saved ? roles.find(r => r.id === saved) : null;
      setSelectedRoleId(restored?.id ?? roles[0].id);
    }
  }, [roles, selectedRoleId]);

  // 선택 역할 세션 스토리지 저장
  useEffect(() => {
    if (selectedRoleId) sessionStorage.setItem('admin-roles-selected', selectedRoleId);
  }, [selectedRoleId]);

  // pendingAccess 관리: 역할 변경 시 완전 초기화, 같은 역할에서 메뉴 재요청 시 신규 메뉴만 추가
  useEffect(() => {
    if (!menus.length || !selectedRoleId) return;
    if (initializedRoleRef.current !== selectedRoleId) {
      // 역할이 바뀐 경우: 서버 데이터로 완전 초기화
      initializedRoleRef.current = selectedRoleId;
      const init: Record<number, AccessLevel> = {};
      for (const m of flattenMenus(menus)) init[m.id] = m.access;
      setPendingAccess(init);
    } else {
      // 같은 역할에서 menus 재요청(윈도우 포커스·드래그 등): 기존 체크 보존, 신규 메뉴만 추가
      setPendingAccess(prev => {
        const updated = { ...prev };
        let changed = false;
        for (const m of flattenMenus(menus)) {
          if (!(m.id in updated)) { updated[m.id] = m.access; changed = true; }
        }
        return changed ? updated : prev;
      });
    }
  }, [menus, selectedRoleId]);

  // 서버 메뉴 → 로컬 메뉴 동기화 (역할별 menuOrder 적용)
  useEffect(() => {
    if (!menus.length) return;
    const role = roles.find(r => r.id === selectedRoleId);
    const menuOrder = role?.menuOrder;
    if (menuOrder?.length) {
      setLocalMenus(sortTreeByOrder(menus, menuOrder));
    } else {
      setLocalMenus(menus);
    }
  }, [menus, roles, selectedRoleId]);


  const selectedRole = roles.find(r => r.id === selectedRoleId) ?? null;
  const adminsForRole = allAdmins.filter(a => a.role?.code === selectedRole?.code);

  // 페이지 이탈 시 사이드바 실제 메뉴로 복원
  useEffect(() => {
    return () => { queryClient.refetchQueries({ queryKey: ['admin-menus-me'] }); };
  }, [queryClient]);

  const handleAccessChange = (id: number, val: AccessLevel) => {
    setPendingAccess(prev => ({ ...prev, [id]: val }));
  };


  // ── 메뉴 드래그: 순서 변경 / 상위 메뉴에 겹치면 하위로 넣기 / 왼쪽으로 끌면 상위로 빼기 ──
  const flatMenus = flattenVisible(localMenus, expandedMenuIds, drag?.activeId ?? null);
  const dropPlan = drag
    ? planDrop(flatMenus, drag.activeId, menuRowRects.current, drag.pointerY, drag.offsetX)
    : null;

  const toggleExpanded = (id: number) => {
    setExpandedMenuIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 드래그 동안 다른 행은 움직이지 않으므로, 시작 직후(드래그 메뉴의 하위가 접힌 뒤) 위치로 판정.
  // 스크롤 이동량은 dnd-kit delta 에 포함돼 있어 별도 보정 불필요
  const dragActiveId = drag?.activeId ?? null;
  useLayoutEffect(() => {
    if (dragActiveId === null) return;
    menuRowRects.current = new Map(
      [...menuRowEls.current].map(([id, el]) => [id, el.getBoundingClientRect()]),
    );
    const list = menuListRef.current;
    menuListOffset.current = list ? list.getBoundingClientRect().top - list.scrollTop : 0;
  }, [dragActiveId]);

  const handleDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const startY = (activatorEvent as PointerEvent).clientY ?? 0;
    setDrag({ activeId: Number(active.id), startY, pointerY: startY, offsetX: 0 });
  };
  const handleDragMove = ({ delta }: DragMoveEvent) => {
    setDrag(prev => (prev ? { ...prev, pointerY: prev.startY + delta.y, offsetX: delta.x } : prev));
  };

  const handleDragEnd = ({ active }: DragEndEvent) => {
    const activeId = Number(active.id);
    const plan = dropPlan;
    setDrag(null);
    if (!plan) return;

    const { flat, parentId } = applyDrop(flatMenus, activeId, plan);
    setLocalMenus(buildTreeFromFlat(flat, expandedMenuIds, activeId));

    // 다른 메뉴 밑으로 들어갔으면 그 메뉴를 펼쳐서 바로 보이게
    if (parentId !== null) setExpandedMenuIds(prev => new Set(prev).add(parentId));

    // 상위 메뉴가 바뀌었으면 저장 시 parentId 반영 (기존 메뉴 수정 대기분과 병합)
    const original = flattenMenus(menus).find(m => m.id === activeId);
    const activeMenu = flatMenus.find(f => f.menu.id === activeId)!.menu;
    if (findParentId(menus, activeId) !== parentId) {
      setPendingMenuEdits(prev => ({
        ...prev,
        [activeId]: {
          ...(prev[activeId] ?? { name: activeMenu.name, path: activeMenu.path, icon: activeMenu.icon }),
          parentId,
        },
      }));
    } else {
      // 원래 상위로 되돌아온 경우: 이름 등 다른 수정이 없으면 대기분 제거
      setPendingMenuEdits(prev => {
        const edit = prev[activeId];
        if (!edit) return prev;
        const next = { ...prev };
        const base = original ?? activeMenu;
        const untouched = edit.name === base.name && edit.path === base.path && edit.icon === base.icon;
        if (untouched) delete next[activeId];
        else next[activeId] = { ...edit, parentId };
        return next;
      });
    }
    // DB 저장·사이드바 갱신은 저장 버튼에서 처리
  };

  const handleSave = async () => {
    if (!selectedRoleId || !menus.length) return;
    setSaving(true);
    try {
      // 이 화면이 관리하는 메뉴 readPermission 목록
      const allMenuReadPerms = new Set(
        flattenMenus(menus).map(m => m.readPermission).filter(Boolean) as string[]
      );

      const role = roles.find(r => r.id === selectedRoleId);

      // 메뉴 read 권한만 제외한 기존 권한 (관리 기능 등) 보존
      const otherPerms = (role?.permissions ?? []).filter(p => !allMenuReadPerms.has(p));

      // 체크된 메뉴 read 권한
      const checkedReadPerms = computePermissions(menus, pendingAccess);

      const permissions = [...new Set([...otherPerms, ...checkedReadPerms])];
      // 상위·하위 전체 메뉴 id 순서 (하위 메뉴 순서도 역할별로 저장)
      const nextOrder = flattenMenus(localMenus).map(m => m.id);
      const serverOrder = flattenMenus(menus).map(m => m.id);
      const prevOrder = role?.menuOrder ?? [];
      const orderChanged = nextOrder.some((id, i) => id !== (serverOrder[i] ?? -1)) ||
        nextOrder.some((id, i) => id !== (prevOrder[i] ?? -1));

      await updateRoleApi(selectedRoleId, {
        permissions,
        ...(orderChanged ? { menuOrder: nextOrder } : {}),
      });

      // 메뉴 수정 사항 반영
      const menuEditEntries = Object.entries(pendingMenuEdits);
      if (menuEditEntries.length > 0) {
        await Promise.all(menuEditEntries.map(([id, dto]) => updateMenuApi(Number(id), dto)));
        setPendingMenuEdits({});
      }

      // 모든 저장 완료 후 사이드바 갱신
      await queryClient.refetchQueries({ queryKey: ['admin-menus-me'] });

      initializedRoleRef.current = null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['menus-for-role', selectedRoleId] }),
        queryClient.invalidateQueries({ queryKey: ['admin-roles'] }),
      ]);
      setSaveResult({ ok: true, msg: '저장되었습니다.' });
    } catch {
      setSaveResult({ ok: false, msg: '저장 중 오류가 발생했습니다.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (admin: AdminAccount, newRoleId: string) => {
    setRoleChangeErrors(prev => ({ ...prev, [admin.idx]: '' }));
    try {
      await updateAdminRoleApi(admin.idx, Number(newRoleId));
      setPendingRoleIds(prev => { const n = { ...prev }; delete n[admin.idx]; return n; });
      refetchAdmins();
    } catch (e: unknown) {
      setRoleChangeErrors(prev => ({
        ...prev,
        [admin.idx]: (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.',
      }));
    }
  };

  const handleSetStatus = async (admin: AdminAccount, active: boolean) => {
    setStatusErrors(prev => ({ ...prev, [admin.idx]: '' }));
    try {
      await setAdminStatusApi(admin.idx, active);
      refetchAdmins();
    } catch (e: unknown) {
      setStatusErrors(prev => ({
        ...prev,
        [admin.idx]: (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '오류가 발생했습니다.',
      }));
    }
  };


  const isSelf = (admin: AdminAccount) => String(admin.idx) === String(currentUser?.idx);

  return (
    <AdminLayout>
      <div className="flex h-full flex-col p-6">
        {/* 헤더 */}
        <div className="mb-6">
          <h1 className="text-xl font-black text-gray-900">권한 관리</h1>
          <p className="mt-0.5 text-sm text-gray-400">역할마다 쓸 수 있는 메뉴와 할 수 있는 작업을 정하고, 관리자 계정에 역할을 줘요.</p>
        </div>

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
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue text-base font-bold text-white">
                      {role.name[0]}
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

        {/* 본문 2열 */}
        <div className="flex gap-5 flex-1 min-h-0">

              {/* 역할별 권한 패널 */}
              <div className="flex w-80 shrink-0 flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-sm overflow-hidden">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-bold text-gray-900">역할별 권한</h2>
                  <div className="flex items-center gap-2">
                    <button onClick={() => { setAddMenuParentId(null); setAddMenuModalOpen(true); }}
                      className="rounded-md bg-gray-100 px-4 py-2 text-base font-semibold text-gray-600 hover:bg-gray-200 transition-colors">
                      메뉴 추가
                    </button>
                    <button onClick={handleSave} disabled={saving}
                      className={`rounded-md px-4 py-2 text-base font-semibold transition-colors ${
                        saving
                          ? 'cursor-not-allowed bg-gray-100 text-gray-400'
                          : 'bg-blue text-white hover:opacity-90'
                      }`}>
                      {saving ? '저장 중...' : '저장'}
                    </button>
                  </div>
                </div>
                <DndContext
                  sensors={sensors}
                  onDragStart={handleDragStart}
                  onDragMove={handleDragMove}
                  onDragEnd={handleDragEnd}
                  onDragCancel={() => setDrag(null)}
                >
                  {/* 드래그 중 다른 행은 제자리 고정 — 끄는 메뉴는 위에 떠서 따라오고, 놓을 위치는 파란 선/강조로 표시 */}
                  <SortableContext items={flatMenus.map(f => f.menu.id)} strategy={() => null}>
                    <div ref={menuListRef} className="relative flex flex-1 flex-col gap-1 overflow-y-auto">
                      {flatMenus.map(({ menu, depth, parentId }) => {
                        const parentCode = parentId !== null ? flatMenus.find(f => f.menu.id === parentId)?.menu.code : undefined;
                        return (
                          <SortableMenuRow
                            key={menu.id}
                            menu={menu}
                            depth={depth}
                            expanded={expandedMenuIds.has(menu.id)}
                            onToggle={() => toggleExpanded(menu.id)}
                            pendingAccess={pendingAccess}
                            onChange={handleAccessChange}
                            disabled={menu.code === 'admin-roles' || parentCode === 'admin-roles'}
                            onEdit={m => setEditMenuTarget(m)}
                            nestTarget={dropPlan?.kind === 'nest' && dropPlan.targetId === menu.id}
                            registerEl={el => {
                              if (el) menuRowEls.current.set(menu.id, el);
                              else menuRowEls.current.delete(menu.id);
                            }}
                          />
                        );
                      })}

                      {/* 끼워 넣을 위치 표시선 — 하나만 두고 위치를 부드럽게 이동 */}
                      {(() => {
                        const rest = drag ? flatMenus.filter(f => f.menu.id !== drag.activeId) : [];
                        let y: number | null = null;
                        let lineDepth = 0;
                        if (dropPlan?.kind === 'insert' && rest.length > 0) {
                          const rects = menuRowRects.current;
                          const target = rest[dropPlan.index];
                          const r = target ? rects.get(target.menu.id) : rects.get(rest[rest.length - 1].menu.id);
                          if (r) y = (target ? r.top - 3 : r.bottom + 1) - menuListOffset.current;
                          lineDepth = dropPlan.depth;
                        }
                        if (y !== null) lastInsertLineY.current = y;
                        return (
                          <div
                            className="pointer-events-none absolute right-0 top-0 h-0.5 rounded-full bg-blue/40 transition-[transform,left,opacity] duration-150 ease-out"
                            style={{
                              transform: `translateY(${y ?? lastInsertLineY.current}px)`,
                              left: lineDepth > 0 ? 12 + 14 + 12 : 0,
                              opacity: y === null ? 0 : 1,
                            }}
                          />
                        );
                      })()}
                    </div>
                  </SortableContext>

                  <DragOverlay dropAnimation={MENU_DROP_ANIMATION}>
                    {(() => {
                      const activeFlat = drag ? flatMenus.find(f => f.menu.id === drag.activeId) : undefined;
                      if (!activeFlat) return null;
                      return (
                        <div className="scale-95 cursor-grabbing rounded-lg bg-white shadow-xl ring-1 ring-blue/30">
                          <MenuRow
                            menu={activeFlat.menu}
                            depth={activeFlat.depth}
                            expanded={false}
                            onToggle={() => {}}
                            pendingAccess={pendingAccess}
                            onChange={() => {}}
                            disabled
                          />
                        </div>
                      );
                    })()}
                  </DragOverlay>
                </DndContext>
              </div>

              {/* 어드민 패널 */}
              <div className="flex flex-1 flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-sm self-start">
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
                          const locked = self;
                          const inactive = admin.status === 'suspended';
                          return (
                            <tr key={admin.idx} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                              <td className="px-4 py-3">
                                <div>
                                  <p className="text-base font-semibold text-gray-800 leading-tight">{admin.name}</p>
                                  <p className="text-sm text-gray-400 leading-tight">{admin.email}</p>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                {(() => {
                                  const pendingId = pendingRoleIds[admin.idx] ?? admin.role?.id ?? '';
                                  const changed = pendingId !== (admin.role?.id ?? '');
                                  return (
                                    <div className="flex flex-col gap-1">
                                      <div className="flex items-center gap-2">
                                        <RoleSelect
                                          value={pendingId}
                                          roles={roles}
                                          onChange={id => setPendingRoleIds(prev => ({ ...prev, [admin.idx]: id }))}
                                          disabled={locked}
                                        />
                                        {changed && (
                                          <button
                                            onClick={() => handleRoleChange(admin, pendingId)}
                                            className="shrink-0 rounded-md bg-blue px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 whitespace-nowrap"
                                          >
                                            역할 변경
                                          </button>
                                        )}
                                      </div>
                                      {roleChangeErrors[admin.idx] && (
                                        <p className="text-xs text-red">{roleChangeErrors[admin.idx]}</p>
                                      )}
                                    </div>
                                  );
                                })()}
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
                                <div className="flex flex-col gap-1">
                                  <div className="flex gap-1.5">
                                    {inactive ? (
                                      <button
                                        onClick={() => handleSetStatus(admin, true)}
                                        disabled={locked}
                                        className="rounded-md bg-green/10 px-4 py-2 text-base font-semibold text-green hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                                      >
                                        활성화
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => handleSetStatus(admin, false)}
                                        disabled={locked}
                                        title={self ? '내 계정은 바꿀 수 없음' : ''}
                                        className="rounded-md bg-red/10 px-4 py-2 text-base font-semibold text-red hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                                      >
                                        비활성화
                                      </button>
                                    )}
                                  </div>
                                  {statusErrors[admin.idx] && (
                                    <p className="text-xs text-red">{statusErrors[admin.idx]}</p>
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
      {editMenuTarget && (
        <EditMenuModal
          menu={editMenuTarget}
          menus={localMenus}
          onClose={() => setEditMenuTarget(null)}
          onConfirm={(id, dto) => {
            setLocalMenus(prev => prev.map(m =>
              m.id === id ? { ...m, name: dto.name, path: dto.path, icon: dto.icon } : m
            ));
            setPendingMenuEdits(prev => ({ ...prev, [id]: dto }));
          }}
        />
      )}
      {addMenuModalOpen && (
        <AddMenuModal
          menus={localMenus}
          defaultParentId={addMenuParentId}
          onClose={() => setAddMenuModalOpen(false)}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ['menus-for-role', selectedRoleId] })}
        />
      )}
      {saveResult && (
        <SaveResultModal
          ok={saveResult.ok}
          msg={saveResult.msg}
          onClose={() => setSaveResult(null)}
        />
      )}
    </AdminLayout>
  );
};

export default AdminRolesPage;
