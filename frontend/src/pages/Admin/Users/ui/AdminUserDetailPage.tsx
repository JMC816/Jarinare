/**
 * @role: pages — 어드민 회원 상세
 * @rule: 레이아웃 조합만 담당, 비즈니스 로직 포함 금지
 */
import { useNavigate, useParams } from 'react-router-dom';
import AdminLayout from '@/widgets/Admin/Layout/ui/AdminLayout';
import UserDetailCard from '@/widgets/Admin/Users/ui/UserDetailCard';

const AdminUserDetailPage = () => {
  const { idx } = useParams<{ idx: string }>();
  const navigate = useNavigate();

  if (!idx) {
    navigate('/admin/users');
    return null;
  }

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/admin/users')}
            className="text-sm text-gray-400 hover:text-gray-700"
          >
            ← 목록
          </button>
          <h1 className="text-xl font-bold text-gray-900">회원 상세</h1>
        </div>
        <UserDetailCard key={idx} idx={idx} />
      </div>
    </AdminLayout>
  );
};

export default AdminUserDetailPage;
