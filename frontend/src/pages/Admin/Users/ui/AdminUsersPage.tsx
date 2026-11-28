/**
 * @role: pages — 어드민 회원
 * @rule: 레이아웃 조합만 담당, 비즈니스 로직 포함 금지
 */
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import UserSearchBar from '@/widgets/Admin/Users/ui/UserSearchBar';
import UserList from '@/widgets/Admin/Users/ui/UserList';
import UserDetailPanel from '@/widgets/Admin/Users/ui/UserDetailPanel';
import { useUserSearchStore } from '@/features/Admin/Users/model/useUserSearchStore';

const AdminUsersPage = () => {
  const { selectedIdx } = useUserSearchStore();

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 p-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">회원</h1>
          <p className="mt-1 text-xs text-gray-400">
            개인정보는 가려서 보여요. 원문을 볼 때마다 감사 로그에 남아요.
          </p>
        </div>
        <UserSearchBar />
        <div className="flex gap-4 items-start">
          <div className="w-[480px] shrink-0">
            <UserList />
          </div>
          <div className="flex-1 min-w-0">
            {selectedIdx ? (
              <UserDetailPanel key={selectedIdx} idx={selectedIdx} />
            ) : (
              <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-gray-200 text-sm text-gray-400">
                목록에서 회원을 선택하세요
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminUsersPage;
