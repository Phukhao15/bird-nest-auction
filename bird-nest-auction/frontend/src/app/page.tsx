'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';

export default function Home() {
  const { user } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (!user) {
      router.push('/auth/login');
    } else {
      const roleMap: Record<string, string> = {
        SELLER: '/seller',
        BUYER: '/buyer',
        EXPERT: '/expert',
        ADMIN: '/admin',
      };
      router.push(roleMap[user.role] || '/auth/login');
    }
  }, [user, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-50">
      <div className="text-brand-700 text-lg font-semibold">กำลังโหลด...</div>
    </div>
  );
}
