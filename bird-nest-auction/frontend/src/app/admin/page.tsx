'use client';
import { useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { NavBar } from '@/components/shared/NavBar';
import { useStore } from '@/lib/store';
import toast from 'react-hot-toast';
import {
  BarChart2, AlertTriangle, Users, CreditCard,
  Play, Square, Plus, RefreshCw,
} from 'lucide-react';

interface DashStats {
  totalSessions: number;
  totalProducts: number;
  totalSold: number;
  totalRevenue: number;
  pendingAnomalies: number;
  pendingTransactions: number;
}

interface AnomalyAlert {
  id: string;
  productId: string;
  buyerId: string;
  amount: number;
  avgAmount: number;
  deviation: number;
  resolved: boolean;
  createdAt: string;
}

interface Session {
  id: string;
  name: string;
  sessionDate: string;
  status: string;
  tables: Array<{
    id: string;
    tableNumber: number;
    status: string;
    closeAt: string;
    _count: { products: number };
  }>;
}

interface Transaction {
  id: string;
  salePrice: number;
  serviceFee: number;
  netSellerAmount: number;
  status: string;
  product: { bagNumber: string; grade: string; weightGrams: number };
}

type Tab = 'overview' | 'sessions' | 'anomalies' | 'transactions' | 'users';

export default function AdminDashboard() {
  const { user } = useStore();
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<DashStats | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyAlert[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  // New session form
  const [newSession, setNewSession] = useState({ name: '', sessionDate: '', notes: '' });
  const [creatingSession, setCreatingSession] = useState(false);

  // New product form
  const [addBagForm, setAddBagForm] = useState({
    bagNumber: '', sellerId: '', tableId: '', weightGrams: '', grade: 'A',
  });

  const load = useCallback(async () => {
    try {
      const [statsRes, anomRes, sessRes, txRes] = await Promise.all([
        api.get('/api/admin/dashboard'),
        api.get('/api/admin/anomalies'),
        api.get('/api/auctions/sessions'),
        api.get('/api/admin/transactions?status=PENDING'),
      ]);
      setStats(statsRes.data);
      setAnomalies(anomRes.data);
      setSessions(sessRes.data);
      setTransactions(txRes.data);
    } catch { toast.error('โหลดข้อมูลไม่สำเร็จ'); }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  // Socket: listen for anomaly alerts
  useEffect(() => {
    const socket = getSocket();
    socket.on('anomaly:alert', (data: AnomalyAlert & { buyerName: string }) => {
      toast.error(`⚠️ Anomaly: ผู้ซื้อ ${data.buyerName} — ราคา ${Number(data.amount).toLocaleString()} ฿`, { duration: 8000 });
      setAnomalies((prev) => [data, ...prev]);
    });
    return () => { socket.off('anomaly:alert'); };
  }, []);

  const resolveAnomaly = async (id: string) => {
    await api.patch(`/api/admin/anomalies/${id}/resolve`, { notes: 'Resolved via admin panel' });
    setAnomalies((prev) => prev.filter((a) => a.id !== id));
    toast.success('Anomaly resolved');
  };

  const openTable = async (tableId: string) => {
    try {
      await api.post(`/api/auctions/tables/${tableId}/open`);
      toast.success('เปิดโต๊ะประมูลแล้ว');
      load();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Error');
    }
  };

  const closeTable = async (tableId: string) => {
    if (!confirm('ปิดโต๊ะนี้?')) return;
    try {
      await api.post(`/api/auctions/tables/${tableId}/close`);
      toast.success('ปิดโต๊ะแล้ว');
      load();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Error');
    }
  };

  const createSession = async () => {
    if (!newSession.name || !newSession.sessionDate) { toast.error('กรุณากรอกข้อมูล'); return; }
    setCreatingSession(true);
    try {
      await api.post('/api/auctions/sessions', newSession);
      toast.success('สร้างรอบประมูลแล้ว');
      setNewSession({ name: '', sessionDate: '', notes: '' });
      load();
    } finally { setCreatingSession(false); }
  };

  const addBag = async () => {
    if (!addBagForm.bagNumber || !addBagForm.sellerId || !addBagForm.tableId || !addBagForm.weightGrams) {
      toast.error('กรุณากรอกข้อมูลให้ครบ'); return;
    }
    try {
      await api.post('/api/products', addBagForm);
      toast.success(`เพิ่มถุง ${addBagForm.bagNumber} แล้ว`);
      setAddBagForm({ bagNumber: '', sellerId: '', tableId: '', weightGrams: '', grade: 'A' });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Error');
    }
  };

  const settleTransaction = async (id: string) => {
    await api.patch(`/api/admin/transactions/${id}/settle`);
    toast.success('ชำระเงินแล้ว');
    load();
  };

  const tabs: Array<{ id: Tab; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }> = [
    { id: 'overview', label: 'ภาพรวม', icon: BarChart2 },
    { id: 'sessions', label: 'จัดการรอบ', icon: Play },
    { id: 'anomalies', label: `แจ้งเตือน${anomalies.length > 0 ? ` (${anomalies.length})` : ''}`, icon: AlertTriangle },
    { id: 'transactions', label: 'ชำระเงิน', icon: CreditCard },
    { id: 'users', label: 'ผู้ใช้งาน', icon: Users },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900">แผงควบคุมแอดมิน</h1>
          <button onClick={load} className="btn-secondary flex items-center gap-2">
            <RefreshCw size={16} /> รีเฟรช
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-200 rounded-xl p-1 mb-6 overflow-x-auto">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                tab === id ? 'bg-white shadow text-brand-700' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>

        {/* Overview */}
        {tab === 'overview' && stats && (
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
              {[
                { label: 'รอบประมูล', value: stats.totalSessions, color: 'text-blue-600' },
                { label: 'ถุงรังนกทั้งหมด', value: stats.totalProducts, color: 'text-gray-700' },
                { label: 'ขายได้', value: stats.totalSold, color: 'text-green-600' },
                { label: 'รายได้รวม (THB)', value: Number(stats.totalRevenue).toLocaleString(), color: 'text-brand-600' },
                { label: 'Anomaly รอดำเนินการ', value: stats.pendingAnomalies, color: 'text-red-600' },
                { label: 'รอชำระเงิน', value: stats.pendingTransactions, color: 'text-amber-600' },
              ].map(({ label, value, color }) => (
                <div key={label} className="card text-center">
                  <div className={`text-3xl font-bold ${color} mb-1`}>{value}</div>
                  <div className="text-sm text-gray-500">{label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sessions */}
        {tab === 'sessions' && (
          <div className="space-y-6">
            {/* Create session */}
            <div className="card">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2"><Plus size={18} /> สร้างรอบประมูลใหม่</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input className="input" placeholder="ชื่อรอบ เช่น รอบเช้า 24 เม.ย." value={newSession.name} onChange={(e) => setNewSession((s) => ({ ...s, name: e.target.value }))} />
                <input type="datetime-local" className="input" value={newSession.sessionDate} onChange={(e) => setNewSession((s) => ({ ...s, sessionDate: e.target.value }))} />
                <input className="input" placeholder="หมายเหตุ (ไม่บังคับ)" value={newSession.notes} onChange={(e) => setNewSession((s) => ({ ...s, notes: e.target.value }))} />
              </div>
              <button onClick={createSession} disabled={creatingSession} className="btn-primary mt-3">
                {creatingSession ? 'กำลังสร้าง...' : '+ สร้างรอบ'}
              </button>
            </div>

            {/* Session list */}
            {sessions.map((session) => (
              <div key={session.id} className="card">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="font-bold text-gray-900">{session.name}</div>
                    <div className="text-sm text-gray-500">{new Date(session.sessionDate).toLocaleString('th-TH')}</div>
                  </div>
                  <span className={`badge-${session.status === 'ACTIVE' ? 'green' : session.status === 'CLOSED' ? 'gray' : 'blue'}`}>
                    {session.status}
                  </span>
                </div>

                {/* Add bag form */}
                <div className="bg-gray-50 rounded-lg p-3 mb-4">
                  <div className="text-xs font-semibold text-gray-600 mb-2">➕ ชั่งน้ำหนักถุงใหม่</div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <input className="input text-sm" placeholder="เลขถุง" value={addBagForm.bagNumber} onChange={(e) => setAddBagForm((f) => ({ ...f, bagNumber: e.target.value }))} />
                    <input className="input text-sm" placeholder="ID ผู้ขาย" value={addBagForm.sellerId} onChange={(e) => setAddBagForm((f) => ({ ...f, sellerId: e.target.value }))} />
                    <select className="input text-sm" value={addBagForm.tableId} onChange={(e) => setAddBagForm((f) => ({ ...f, tableId: e.target.value }))}>
                      <option value="">โต๊ะ</option>
                      {session.tables.map((t) => <option key={t.id} value={t.id}>โต๊ะ {t.tableNumber}</option>)}
                    </select>
                    <input type="number" className="input text-sm" placeholder="น้ำหนัก (g)" value={addBagForm.weightGrams} onChange={(e) => setAddBagForm((f) => ({ ...f, weightGrams: e.target.value }))} />
                    <button onClick={addBag} className="btn-primary text-sm py-1">บันทึก</button>
                  </div>
                </div>

                {/* Tables */}
                <div className="space-y-2">
                  {session.tables.map((table) => (
                    <div key={table.id} className="flex items-center justify-between bg-white border rounded-lg px-4 py-3">
                      <div>
                        <span className="font-semibold">โต๊ะ {table.tableNumber}</span>
                        <span className="text-sm text-gray-500 ml-3">{table._count.products} ถุง</span>
                        {table.closeAt && <span className="text-xs text-gray-400 ml-2">ปิด {new Date(table.closeAt).toLocaleTimeString('th-TH')}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`badge-${table.status === 'OPEN' ? 'green' : table.status === 'CLOSED' ? 'gray' : 'blue'}`}>{table.status}</span>
                        {table.status === 'WAITING' && (
                          <button onClick={() => openTable(table.id)} className="btn-primary text-xs py-1 px-3 flex items-center gap-1">
                            <Play size={12} /> เปิด
                          </button>
                        )}
                        {table.status === 'OPEN' && (
                          <button onClick={() => closeTable(table.id)} className="btn-danger text-xs py-1 px-3 flex items-center gap-1">
                            <Square size={12} /> ปิด
                          </button>
                        )}
                        <a
                          href={`${process.env.NEXT_PUBLIC_API_URL}/api/documents/winner-list/${session.id}`}
                          target="_blank"
                          className="text-xs text-brand-600 hover:underline"
                        >
                          📄 รายการผู้ชนะ
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Anomalies */}
        {tab === 'anomalies' && (
          <div className="card p-0 overflow-hidden">
            <div className="px-6 py-4 border-b bg-red-50">
              <h2 className="font-semibold text-red-800 flex items-center gap-2">
                <AlertTriangle size={18} /> แจ้งเตือนราคาผิดปกติ
              </h2>
            </div>
            {anomalies.length === 0 ? (
              <div className="p-8 text-center text-gray-400">ไม่มีการแจ้งเตือน</div>
            ) : (
              <div className="divide-y">
                {anomalies.map((a) => (
                  <div key={a.id} className="px-6 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-red-700">ราคาผิดปกติ!</div>
                      <div className="text-sm text-gray-600">
                        ราคาที่ใส่: <span className="font-bold">{Number(a.amount).toLocaleString()}</span> ฿ |
                        ค่าเฉลี่ย: {Number(a.avgAmount).toLocaleString()} ฿ |
                        เบี่ยงเบน: {(Number(a.deviation) * 100).toFixed(0)}%
                      </div>
                      <div className="text-xs text-gray-400">Product: {a.productId.slice(0, 8)} | {new Date(a.createdAt).toLocaleString('th-TH')}</div>
                    </div>
                    <button onClick={() => resolveAnomaly(a.id)} className="btn-secondary text-sm py-1 px-3 whitespace-nowrap">
                      ✅ แก้ไขแล้ว
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Transactions */}
        {tab === 'transactions' && (
          <div className="card p-0 overflow-hidden">
            <div className="px-6 py-4 border-b">
              <h2 className="font-semibold text-gray-800">รายการชำระเงิน (รอดำเนินการ)</h2>
            </div>
            {transactions.length === 0 ? (
              <div className="p-8 text-center text-gray-400">ไม่มีรายการรอ</div>
            ) : (
              <div className="divide-y">
                {transactions.map((txn) => (
                  <div key={txn.id} className="px-6 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold">{txn.product.bagNumber} | {txn.product.grade}</div>
                      <div className="text-sm text-gray-600">
                        ราคาขาย: <span className="font-bold text-green-700">{Number(txn.salePrice).toLocaleString()}</span> ฿ |
                        ค่าบริการ (1%): {Number(txn.serviceFee).toLocaleString()} ฿ |
                        โอนให้ผู้ขาย: <span className="font-bold">{Number(txn.netSellerAmount).toLocaleString()}</span> ฿
                      </div>
                    </div>
                    <button onClick={() => settleTransaction(txn.id)} className="btn-primary text-sm py-1 px-3">
                      ✅ โอนเงินแล้ว
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Users placeholder */}
        {tab === 'users' && <UsersTab />}
      </div>
    </div>
  );
}

function UsersTab() {
  const [users, setUsers] = useState<Array<{ id: string; firstName: string; lastName: string; email: string; role: string; isActive: boolean }>>([]);
  const [roleFilter, setRoleFilter] = useState('');

  useEffect(() => {
    api.get(`/api/admin/users${roleFilter ? `?role=${roleFilter}` : ''}`).then(({ data }) => setUsers(data)).catch(() => {});
  }, [roleFilter]);

  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-6 py-4 border-b flex items-center gap-4">
        <h2 className="font-semibold text-gray-800 flex-1">ผู้ใช้งานทั้งหมด</h2>
        <select className="input w-auto" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">ทุก Role</option>
          {['SELLER', 'BUYER', 'EXPERT', 'ADMIN'].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      <div className="divide-y">
        {users.map((u) => (
          <div key={u.id} className="px-6 py-3 flex items-center justify-between">
            <div>
              <span className="font-medium">{u.firstName} {u.lastName}</span>
              <span className="text-sm text-gray-400 ml-2">{u.email}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge-blue text-xs">{u.role}</span>
              <span className={u.isActive ? 'badge-green' : 'badge-red'}>{u.isActive ? 'Active' : 'Inactive'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
