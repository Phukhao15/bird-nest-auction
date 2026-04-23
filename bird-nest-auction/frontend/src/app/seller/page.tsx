'use client';
import { useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { useStore } from '@/lib/store';
import { NavBar } from '@/components/shared/NavBar';
import toast from 'react-hot-toast';
import { Package, TrendingUp, AlertCircle, CheckCircle } from 'lucide-react';

interface BidSummary {
  firstPrice: number | null;
  secondPrice: number | null;
  diffPercent: string | null;
  totalBids: number;
}

interface Product {
  id: string;
  bagNumber: string;
  weightGrams: number;
  grade: string | null;
  status: string;
  memoPrice: number | null;
  quickClosePrice: number | null;
  reservePrice: number | null;
  finalPrice: number | null;
  table: { tableNumber: number; status: string; closeAt: string } | null;
  scoring: { overallScore: number; gradeLabel: string; recommendation: string } | null;
  bidSummary?: BidSummary;
}

export default function SellerDashboard() {
  const { user } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [editPrices, setEditPrices] = useState<Record<string, { reserve?: string; quick?: string; memo?: string }>>({});
  const [bidSummaries, setBidSummaries] = useState<Record<string, BidSummary>>({});

  const loadProducts = useCallback(async () => {
    try {
      const { data } = await api.get('/api/products');
      setProducts(data);
    } catch {
      toast.error('โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadProducts();

    // Real-time updates
    const socket = getSocket();

    socket.on('bid:update', ({ productId, firstPrice, secondPrice, diffPercent, totalBids }: BidSummary & { productId: string }) => {
      setBidSummaries((prev) => ({ ...prev, [productId]: { firstPrice, secondPrice, diffPercent, totalBids } }));
    });

    socket.on('product:status', ({ productId, status, finalPrice }: { productId: string; status: string; finalPrice?: number }) => {
      setProducts((prev) => prev.map((p) => p.id === productId ? { ...p, status, finalPrice: finalPrice ?? p.finalPrice } : p));
    });

    return () => {
      socket.off('bid:update');
      socket.off('product:status');
    };
  }, [user, loadProducts]);

  // Subscribe to all active products
  useEffect(() => {
    const socket = getSocket();
    products.filter((p) => p.status === 'ACTIVE').forEach((p) => {
      socket.emit('subscribe:product', { productId: p.id });
    });
  }, [products]);

  const updatePrice = async (productId: string, field: 'reservePrice' | 'memoPrice' | 'quickClosePrice', value: string) => {
    try {
      await api.patch(`/api/products/${productId}`, { [field]: parseFloat(value) });
      toast.success('อัพเดตราคาสำเร็จ');
      loadProducts();
    } catch {
      toast.error('อัพเดตราคาไม่สำเร็จ');
    }
  };

  const cancelBag = async (productId: string) => {
    if (!confirm('ยืนยันการยกเลิกถุงนี้?')) return;
    try {
      await api.post(`/api/products/${productId}/cancel`, { reason: 'ผู้ขายขอยกเลิก' });
      toast.success('ยกเลิกถุงสำเร็จ สิทธิ์จะถูกโอนให้ผู้ประมูลลำดับ 2');
      loadProducts();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || 'ยกเลิกไม่สำเร็จ');
    }
  };

  const statusColor: Record<string, string> = {
    PENDING: 'badge-gray',
    ACTIVE: 'badge-blue',
    SOLD: 'badge-green',
    WITHDRAWN: 'badge-red',
    CANCELLED: 'badge-red',
  };
  const statusLabel: Record<string, string> = {
    PENDING: 'รอเข้าประมูล',
    ACTIVE: 'กำลังประมูล',
    SOLD: 'ขายได้',
    WITHDRAWN: 'ถูกดึงกลับ',
    CANCELLED: 'ยกเลิก',
  };

  const totalSold = products.filter((p) => p.status === 'SOLD');
  const totalEarnings = totalSold.reduce((s, p) => s + (p.finalPrice ? Number(p.finalPrice) * 0.99 : 0), 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">แดชบอร์ดผู้ขาย</h1>
          <p className="text-gray-500 mt-1">สวัสดี, {user?.firstName} — ติดตามสถานะถุงรังนกของคุณแบบ Real-time</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'ถุงทั้งหมด', value: products.length, icon: Package, color: 'text-blue-600' },
            { label: 'กำลังประมูล', value: products.filter((p) => p.status === 'ACTIVE').length, icon: TrendingUp, color: 'text-amber-600' },
            { label: 'ขายได้', value: totalSold.length, icon: CheckCircle, color: 'text-green-600' },
            { label: 'รายได้สุทธิ (THB)', value: totalEarnings.toLocaleString('th-TH', { maximumFractionDigits: 0 }), icon: AlertCircle, color: 'text-brand-600' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="card flex items-center gap-4">
              <Icon size={28} className={color} />
              <div>
                <div className="text-xs text-gray-500">{label}</div>
                <div className="text-xl font-bold text-gray-900">{value}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Product list */}
        <div className="card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">รายการถุงรังนก</h2>
            <button onClick={loadProducts} className="btn-secondary text-sm py-1 px-3">รีเฟรช</button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-gray-500">กำลังโหลด...</div>
          ) : products.length === 0 ? (
            <div className="p-8 text-center text-gray-400">ยังไม่มีถุงรังนกในระบบ</div>
          ) : (
            <div className="divide-y">
              {products.map((product) => {
                const summary = bidSummaries[product.id];
                const isActive = product.status === 'ACTIVE';
                const ep = editPrices[product.id] || {};

                return (
                  <div key={product.id} className="px-6 py-5 hover:bg-gray-50 transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-4">

                      {/* Product info */}
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-gray-900">{product.bagNumber}</span>
                          <span className={statusColor[product.status]}>{statusLabel[product.status]}</span>
                          {product.grade && <span className="badge-gray">{product.grade}</span>}
                        </div>
                        <div className="text-sm text-gray-500 space-y-0.5">
                          <div>น้ำหนัก: {product.weightGrams.toLocaleString()} g</div>
                          {product.table && <div>โต๊ะ: {product.table.tableNumber} | ปิด: {new Date(product.table.closeAt).toLocaleTimeString('th-TH')}</div>}
                          {product.scoring && (
                            <div className="text-brand-600">⭐ คะแนน: {product.scoring.overallScore}/10 — {product.scoring.gradeLabel}</div>
                          )}
                        </div>
                      </div>

                      {/* Real-time bid panel (active products) */}
                      {isActive && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 min-w-[200px]">
                          <div className="text-xs text-amber-700 font-semibold mb-2">📊 ราคาปัจจุบัน (Realtime)</div>
                          {summary ? (
                            <>
                              <div className="flex justify-between text-sm">
                                <span className="text-gray-600">อันดับ 1:</span>
                                <span className="font-bold text-green-700">{summary.firstPrice ? summary.firstPrice.toLocaleString() + ' ฿' : '-'}</span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-gray-600">อันดับ 2:</span>
                                <span className="font-semibold text-gray-700">{summary.secondPrice ? summary.secondPrice.toLocaleString() + ' ฿' : '-'}</span>
                              </div>
                              {summary.diffPercent && (
                                <div className="text-xs text-amber-600 mt-1">ส่วนต่าง: {summary.diffPercent}%</div>
                              )}
                              <div className="text-xs text-gray-400 mt-1">ผู้เสนอราคา: {summary.totalBids} ครั้ง</div>
                            </>
                          ) : (
                            <div className="text-xs text-gray-400">รอข้อมูล...</div>
                          )}
                        </div>
                      )}

                      {/* Price inputs (seller can set) */}
                      {(product.status === 'PENDING' || isActive) && (
                        <div className="space-y-2 min-w-[200px]">
                          <div className="text-xs font-semibold text-gray-600 mb-1">ตั้งราคา</div>
                          {[
                            { key: 'memo', label: 'ราคาคาดหวัง', field: 'memoPrice' as const },
                            { key: 'quick', label: 'ราคาปิดด่วน', field: 'quickClosePrice' as const },
                            { key: 'reserve', label: 'ราคาประกัน', field: 'reservePrice' as const },
                          ].map(({ key, label, field }) => (
                            <div key={key} className="flex gap-1">
                              <input
                                type="number"
                                placeholder={label}
                                value={ep[key as keyof typeof ep] || ''}
                                onChange={(e) => setEditPrices((p) => ({ ...p, [product.id]: { ...p[product.id], [key]: e.target.value } }))}
                                className="input text-sm py-1 px-2"
                              />
                              <button
                                onClick={() => updatePrice(product.id, field, ep[key as keyof typeof ep] || '')}
                                disabled={!ep[key as keyof typeof ep]}
                                className="btn-primary text-xs py-1 px-2 whitespace-nowrap"
                              >
                                บันทึก
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Final price / cancel */}
                      <div className="text-right">
                        {product.status === 'SOLD' && (
                          <>
                            <div className="text-sm text-gray-500">ราคาที่ขายได้</div>
                            <div className="text-xl font-bold text-green-700">{Number(product.finalPrice).toLocaleString()} ฿</div>
                            <div className="text-xs text-gray-400">สุทธิ: {(Number(product.finalPrice) * 0.99).toLocaleString()} ฿ (หัก 1%)</div>
                            <button
                              onClick={() => cancelBag(product.id)}
                              className="mt-2 text-xs text-red-600 hover:underline"
                            >
                              ยกเลิก (ใช้สิทธิ์)
                            </button>
                          </>
                        )}
                        <a
                          href={`${process.env.NEXT_PUBLIC_API_URL}/api/documents/weight-slip/${product.id}`}
                          target="_blank"
                          className="block mt-2 text-xs text-brand-600 hover:underline"
                        >
                          📄 ใบชั่งน้ำหนัก
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
