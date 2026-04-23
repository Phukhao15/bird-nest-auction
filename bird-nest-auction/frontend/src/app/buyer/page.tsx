'use client';
import { useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { useStore } from '@/lib/store';
import { NavBar } from '@/components/shared/NavBar';
import toast from 'react-hot-toast';
import { Clock, ShoppingCart } from 'lucide-react';

interface Scoring {
  overallScore: number;
  gradeLabel: string;
  recommendation: string;
  colorScore: number;
  cleanlinessScore: number;
  moistureScore: number;
}

interface Product {
  id: string;
  bagNumber: string;
  weightGrams: number;
  grade: string | null;
  status: string;
  scoring: Scoring | null;
  table: { tableNumber: number; status: string; closeAt: string } | null;
  seller: { firstName: string; lastName: string };
}

interface AuctionSession {
  id: string;
  name: string;
  sessionDate: string;
  status: string;
  tables: Array<{ id: string; tableNumber: number; status: string; closeAt: string }>;
}

interface BidEntry {
  amount: string;
  memo: string;
}

export default function BuyerDashboard() {
  const { user, bidStatuses, setBidStatus, setTableTimer, tableTimers } = useStore();
  const [sessions, setSessions] = useState<AuctionSession[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [bidEntries, setBidEntries] = useState<Record<string, BidEntry>>({});
  const [bulkAmount, setBulkAmount] = useState('');
  const [loading, setLoading] = useState(false);

  const loadSessions = useCallback(async () => {
    const { data } = await api.get('/api/auctions/sessions');
    setSessions(data);
    const active = data.find((s: AuctionSession) => s.status === 'ACTIVE');
    if (active) setSelectedSession(active.id);
  }, []);

  const loadProducts = useCallback(async (tableId: string) => {
    if (!tableId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/api/products?tableId=${tableId}&status=ACTIVE`);
      setProducts(data);
    } catch { toast.error('โหลดสินค้าไม่สำเร็จ'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (selectedTable) loadProducts(selectedTable);
  }, [selectedTable, loadProducts]);

  // Socket subscriptions
  useEffect(() => {
    if (!user || !selectedTable) return;
    const socket = getSocket();

    socket.emit('subscribe:table', { tableId: selectedTable });
    products.forEach((p) => socket.emit('subscribe:product', { productId: p.id }));

    socket.on('bid:status', ({ productId, isWinning }: { productId: string; isWinning: boolean }) => {
      setBidStatus(productId, isWinning);
    });

    socket.on('timer:tick', ({ tableId, secondsLeft }: { tableId: string; secondsLeft: number }) => {
      setTableTimer(tableId, secondsLeft);
    });

    socket.on('product:status', ({ productId, status }: { productId: string; status: string }) => {
      setProducts((prev) => prev.map((p) => p.id === productId ? { ...p, status } : p));
    });

    socket.on('bid:placed', ({ productId, isWinning }: { productId: string; isWinning: boolean }) => {
      toast(isWinning ? '🔵 คุณเป็นผู้ให้ราคาสูงสุด!' : '🔴 มีคนให้ราคาสูงกว่า', { icon: isWinning ? '🔵' : '🔴' });
    });

    socket.on('bid:error', ({ message }: { message: string }) => {
      toast.error(message);
    });

    return () => {
      socket.off('bid:status');
      socket.off('timer:tick');
      socket.off('product:status');
      socket.off('bid:placed');
      socket.off('bid:error');
    };
  }, [user, selectedTable, products, setBidStatus, setTableTimer]);

  const placeBid = (productId: string) => {
    const entry = bidEntries[productId];
    if (!entry?.amount) { toast.error('กรุณาใส่ราคา'); return; }
    const socket = getSocket();
    socket.emit('bid:place', { productId, amount: parseFloat(entry.amount) });
  };

  const bulkFightBack = () => {
    if (!bulkAmount) { toast.error('กรุณาใส่จำนวนเงินที่จะเพิ่ม'); return; }
    const outbidProducts = products.filter((p) => p.status === 'ACTIVE' && bidStatuses[p.id] === false);
    if (outbidProducts.length === 0) { toast('ไม่มีถุงที่ถูกประมูลทับ'); return; }

    const socket = getSocket();
    const bids = outbidProducts.map((p) => {
      const myLastBid = bidEntries[p.id]?.amount ? parseFloat(bidEntries[p.id].amount) : 0;
      return { productId: p.id, amount: myLastBid + parseFloat(bulkAmount) };
    });
    socket.emit('bid:bulk', bids);
    toast.success(`ส่งราคาสู้สำหรับ ${outbidProducts.length} ถุง`);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const currentSession = sessions.find((s) => s.id === selectedSession);
  const outbidCount = products.filter((p) => p.status === 'ACTIVE' && bidStatuses[p.id] === false).length;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      <div className="max-w-7xl mx-auto px-4 py-8">

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">ห้องประมูล</h1>
          <p className="text-gray-500 mt-1">Blind Bid — คุณไม่สามารถเห็นราคาของผู้ซื้อรายอื่น</p>
        </div>

        {/* Session / Table selector */}
        <div className="flex flex-wrap gap-4 mb-6">
          <select
            className="input w-auto min-w-[200px]"
            value={selectedSession}
            onChange={(e) => { setSelectedSession(e.target.value); setSelectedTable(''); setProducts([]); }}
          >
            <option value="">-- เลือกรอบประมูล --</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name} [{s.status}]</option>
            ))}
          </select>

          {currentSession && (
            <select
              className="input w-auto min-w-[160px]"
              value={selectedTable}
              onChange={(e) => setSelectedTable(e.target.value)}
            >
              <option value="">-- เลือกโต๊ะ --</option>
              {currentSession.tables.map((t) => (
                <option key={t.id} value={t.id}>โต๊ะ {t.tableNumber} [{t.status}]</option>
              ))}
            </select>
          )}

          {selectedTable && tableTimers[selectedTable] !== undefined && (
            <div className={`flex items-center gap-2 px-4 py-2 rounded-lg font-mono font-bold text-lg ${tableTimers[selectedTable] < 60 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
              <Clock size={18} />
              {formatTimer(tableTimers[selectedTable])}
            </div>
          )}
        </div>

        {/* Bulk fight-back bar */}
        {outbidCount > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex flex-wrap items-center gap-4">
            <div className="flex-1">
              <div className="font-semibold text-red-800">🔴 คุณถูกประมูลทับ {outbidCount} ถุง</div>
              <div className="text-sm text-red-600">ใส่จำนวนเงินที่ต้องการเพิ่มเพื่อสู้ราคาทุกถุงพร้อมกัน</div>
            </div>
            <div className="flex gap-2 items-center">
              <input
                type="number"
                placeholder="เพิ่ม ฿..."
                value={bulkAmount}
                onChange={(e) => setBulkAmount(e.target.value)}
                className="input w-36"
              />
              <button onClick={bulkFightBack} className="btn-danger whitespace-nowrap">
                ⚔️ สู้ทุกถุง
              </button>
            </div>
          </div>
        )}

        {/* Product grid */}
        {loading ? (
          <div className="text-center py-16 text-gray-400">กำลังโหลดสินค้า...</div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            {selectedTable ? 'ไม่มีสินค้าที่กำลังประมูล' : 'กรุณาเลือกรอบประมูลและโต๊ะ'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((product) => {
              const isWinning = bidStatuses[product.id];
              const hasBid = bidStatuses[product.id] !== undefined;
              const entry = bidEntries[product.id] || { amount: '', memo: '' };

              return (
                <div key={product.id} className={`card relative border-2 transition-all ${
                  hasBid
                    ? isWinning
                      ? 'border-blue-400 shadow-blue-100'
                      : 'border-red-400 shadow-red-100'
                    : 'border-gray-100'
                }`}>

                  {/* Winning indicator */}
                  {hasBid && (
                    <div className={`absolute top-3 right-3 text-2xl`}>
                      {isWinning ? '🔵' : '🔴'}
                    </div>
                  )}

                  {/* Product info */}
                  <div className="mb-3">
                    <div className="font-bold text-gray-900 text-lg">{product.bagNumber}</div>
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {product.grade && <span className="badge-gray">{product.grade}</span>}
                      <span className="badge-blue">{product.weightGrams.toLocaleString()} g</span>
                    </div>
                  </div>

                  {/* Expert scoring */}
                  {product.scoring && (
                    <div className="bg-amber-50 rounded-lg p-3 mb-3 text-sm">
                      <div className="font-semibold text-amber-800 mb-1">
                        ⭐ คะแนนผู้เชี่ยวชาญ: {product.scoring.overallScore}/10
                      </div>
                      <div className="flex gap-2 text-xs text-amber-700 flex-wrap">
                        <span>เกรด: {product.scoring.gradeLabel}</span>
                        <span>สี: {product.scoring.colorScore}</span>
                        <span>ความสะอาด: {product.scoring.cleanlinessScore}</span>
                        <span>ความชื้น: {product.scoring.moistureScore}</span>
                      </div>
                      {product.scoring.recommendation && (
                        <p className="text-xs text-amber-600 mt-1 italic">"{product.scoring.recommendation}"</p>
                      )}
                    </div>
                  )}

                  {/* Bid form */}
                  <div className="space-y-2 mt-4">
                    <input
                      type="number"
                      placeholder="ราคาเสนอ (THB)"
                      value={entry.amount}
                      onChange={(e) => setBidEntries((prev) => ({ ...prev, [product.id]: { ...entry, amount: e.target.value } }))}
                      className="input"
                    />
                    <input
                      type="text"
                      placeholder="บันทึกส่วนตัว (Memo)"
                      value={entry.memo}
                      onChange={(e) => setBidEntries((prev) => ({ ...prev, [product.id]: { ...entry, memo: e.target.value } }))}
                      className="input text-sm"
                    />
                    <button
                      onClick={() => placeBid(product.id)}
                      disabled={product.status !== 'ACTIVE' || !entry.amount}
                      className={`w-full font-semibold py-2 rounded-lg transition-colors ${
                        product.status !== 'ACTIVE'
                          ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                          : 'bg-brand-600 hover:bg-brand-700 text-white'
                      }`}
                    >
                      {product.status !== 'ACTIVE' ? 'ปิดแล้ว' : '🏷️ เสนอราคา'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* My purchase history */}
        <div className="mt-10">
          <h2 className="text-lg font-bold text-gray-800 mb-4">
            <ShoppingCart size={20} className="inline mr-2" />
            ประวัติการประมูล
          </h2>
          <BuyerHistory />
        </div>
      </div>
    </div>
  );
}

function BuyerHistory() {
  const [history, setHistory] = useState<unknown[]>([]);
  useEffect(() => {
    api.get('/api/bids/my').then(({ data }) => setHistory(data)).catch(() => {});
  }, []);

  if (history.length === 0) return <div className="text-gray-400 text-sm">ยังไม่มีประวัติ</div>;

  return (
    <div className="space-y-2">
      {(history as Array<{
        id: string;
        product: {
          bagNumber: string;
          grade: string;
          table: { tableNumber: number; session: { name: string } };
        };
        myBestAmount: number;
        isCurrentlyWinning: boolean;
      }>).map((bid) => (
        <div key={bid.id} className="card flex items-center justify-between py-3">
          <div>
            <span className="font-semibold">{bid.product?.bagNumber}</span>
            <span className="text-gray-400 text-sm ml-2">{bid.product?.table?.session?.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-bold">{Number(bid.myBestAmount).toLocaleString()} ฿</span>
            <span className={bid.isCurrentlyWinning ? 'badge-green' : 'badge-red'}>
              {bid.isCurrentlyWinning ? '✅ ชนะ' : '❌ แพ้'}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
