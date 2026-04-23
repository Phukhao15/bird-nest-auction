'use client';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { Bell, LogOut } from 'lucide-react';

export function NavBar() {
  const { user, logout, unreadCount } = useStore();
  const router = useRouter();

  const handleLogout = () => {
    logout();
    router.push('/auth/login');
  };

  const roleLabel: Record<string, string> = {
    SELLER: '🌾 ผู้ขาย',
    BUYER: '🛒 ผู้ซื้อ',
    EXPERT: '🔬 ผู้เชี่ยวชาญ',
    ADMIN: '🏪 แอดมิน',
  };

  return (
    <nav className="bg-white border-b border-gray-200 sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🪺</span>
            <span className="text-brand-700 font-bold text-lg hidden sm:block">ระบบประมูลรังนก</span>
          </div>

          <div className="flex items-center gap-4">
            {user && (
              <>
                <span className="text-sm font-medium text-gray-600">
                  {roleLabel[user.role]} — {user.firstName}
                </span>

                <button className="relative p-2 rounded-lg hover:bg-gray-100">
                  <Bell size={20} className="text-gray-600" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <button onClick={handleLogout} className="flex items-center gap-1 text-sm text-gray-600 hover:text-red-600 transition-colors">
                  <LogOut size={18} />
                  <span className="hidden sm:block">ออกจากระบบ</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
