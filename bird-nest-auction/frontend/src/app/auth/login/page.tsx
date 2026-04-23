'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { useStore } from '@/lib/store';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuth } = useStore();
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/login', { email, password });
      setAuth(data.user, data.token);

      const roleMap: Record<string, string> = {
        SELLER: '/seller',
        BUYER: '/buyer',
        EXPERT: '/expert',
        ADMIN: '/admin',
      };
      toast.success(`ยินดีต้อนรับ ${data.user.firstName}!`);
      router.push(roleMap[data.user.role] || '/');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'เข้าสู่ระบบไม่สำเร็จ';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (email: string, pwd: string) => {
    setEmail(email); setPassword(pwd);
    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/login', { email, password: pwd });
      setAuth(data.user, data.token);
      const roleMap: Record<string, string> = { SELLER: '/seller', BUYER: '/buyer', EXPERT: '/expert', ADMIN: '/admin' };
      router.push(roleMap[data.user.role] || '/');
    } catch {
      toast.error('Quick login failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-800 to-brand-600 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">🪺</div>
          <h1 className="text-white text-3xl font-bold">ระบบประมูลรังนก</h1>
          <p className="text-brand-200 mt-1">Bird's Nest Auction Platform</p>
        </div>

        {/* Login form */}
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <h2 className="text-xl font-bold text-gray-800 mb-6">เข้าสู่ระบบ</h2>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">อีเมล</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="your@email.com"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">รหัสผ่าน</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
                placeholder="••••••••"
                required
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full text-center mt-2">
              {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
          </form>

          <div className="mt-4 text-center text-sm text-gray-500">
            ยังไม่มีบัญชี?{' '}
            <a href="/auth/register" className="text-brand-600 font-semibold hover:underline">สมัครสมาชิก</a>
          </div>

          {/* Quick-login for demo */}
          <div className="mt-6 border-t pt-4">
            <p className="text-xs text-gray-500 text-center mb-3">Demo accounts (สาธิต)</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { label: '🏪 Admin', email: 'admin@birdnest.th', pwd: 'Admin@1234' },
                { label: '🔬 Expert', email: 'expert@birdnest.th', pwd: 'Expert@1234' },
                { label: '🌾 Seller', email: 'seller1@birdnest.th', pwd: 'Seller@1234' },
                { label: '🛒 Buyer', email: 'buyer1@birdnest.th', pwd: 'Buyer@1234' },
              ].map(({ label, email: e, pwd }) => (
                <button
                  key={e}
                  onClick={() => quickLogin(e, pwd)}
                  className="border border-brand-200 text-brand-700 rounded-lg py-1.5 px-2 hover:bg-brand-50 transition-colors text-center"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
