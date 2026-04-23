'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { NavBar } from '@/components/shared/NavBar';
import { useStore } from '@/lib/store';
import toast from 'react-hot-toast';
import { Star } from 'lucide-react';

interface Product {
  id: string;
  bagNumber: string;
  weightGrams: number;
  grade: string | null;
  status: string;
  seller: { firstName: string; lastName: string };
  table: { tableNumber: number } | null;
}

const ScoreSlider = ({
  label, value, onChange,
}: { label: string; value: number; onChange: (v: number) => void }) => (
  <div>
    <div className="flex justify-between text-sm mb-1">
      <span className="text-gray-600">{label}</span>
      <span className="font-bold text-brand-700">{value}/10</span>
    </div>
    <input
      type="range" min={0} max={10} value={value}
      onChange={(e) => onChange(parseInt(e.target.value))}
      className="w-full accent-brand-600"
    />
  </div>
);

export default function ExpertDashboard() {
  const { user } = useStore();
  const [pending, setPending] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [scoring, setScoring] = useState({
    gradeScore: 5, colorScore: 5, cleanlinessScore: 5, moistureScore: 5,
    gradeLabel: 'A', recommendation: '', mediaUrl: '',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/api/expert/pending').then(({ data }) => setPending(data)).catch(() => toast.error('โหลดข้อมูลไม่สำเร็จ'));
  }, [user]);

  const submitScoring = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      await api.post('/api/expert/score', { productId: selected.id, ...scoring });
      toast.success(`ให้คะแนนถุง ${selected.bagNumber} สำเร็จ!`);
      setPending((prev) => prev.filter((p) => p.id !== selected.id));
      setSelected(null);
    } catch {
      toast.error('บันทึกคะแนนไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  const overall = Math.round((scoring.gradeScore + scoring.colorScore + scoring.cleanlinessScore + scoring.moistureScore) / 4);

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">แผงผู้เชี่ยวชาญ</h1>
          <p className="text-gray-500">ตรวจสอบและให้คะแนนรังนกเพื่อช่วยผู้ซื้อออนไลน์</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Pending list */}
          <div className="card p-0 overflow-hidden">
            <div className="px-6 py-4 border-b">
              <h2 className="font-semibold text-gray-800">รอให้คะแนน ({pending.length} ถุง)</h2>
            </div>
            <div className="divide-y max-h-[500px] overflow-y-auto">
              {pending.length === 0 ? (
                <div className="p-8 text-center text-gray-400">ไม่มีรายการที่รอให้คะแนน</div>
              ) : (
                pending.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className={`w-full text-left px-6 py-4 hover:bg-brand-50 transition-colors ${selected?.id === p.id ? 'bg-brand-50 border-l-4 border-brand-500' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{p.bagNumber}</div>
                        <div className="text-sm text-gray-500">{p.weightGrams}g | โต๊ะ {p.table?.tableNumber || '-'}</div>
                        <div className="text-xs text-gray-400">ผู้ขาย: {p.seller.firstName} {p.seller.lastName}</div>
                      </div>
                      <Star size={20} className="text-amber-400" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Scoring form */}
          <div className="card">
            {!selected ? (
              <div className="flex flex-col items-center justify-center h-full py-16 text-gray-400">
                <Star size={40} className="mb-3 text-gray-300" />
                <p>เลือกถุงรังนกจากรายการด้านซ้าย</p>
              </div>
            ) : (
              <>
                <div className="mb-5">
                  <h3 className="text-lg font-bold text-gray-900">ให้คะแนน: {selected.bagNumber}</h3>
                  <p className="text-sm text-gray-500">{selected.weightGrams}g | {selected.grade || 'ยังไม่ระบุเกรด'}</p>
                </div>

                <div className="space-y-4 mb-5">
                  <ScoreSlider label="เกรด (Grade)" value={scoring.gradeScore} onChange={(v) => setScoring((s) => ({ ...s, gradeScore: v }))} />
                  <ScoreSlider label="สี (Color)" value={scoring.colorScore} onChange={(v) => setScoring((s) => ({ ...s, colorScore: v }))} />
                  <ScoreSlider label="ความสะอาด (Cleanliness)" value={scoring.cleanlinessScore} onChange={(v) => setScoring((s) => ({ ...s, cleanlinessScore: v }))} />
                  <ScoreSlider label="ความชื้น (Moisture)" value={scoring.moistureScore} onChange={(v) => setScoring((s) => ({ ...s, moistureScore: v }))} />
                </div>

                <div className="bg-amber-50 rounded-lg p-3 mb-4 flex items-center gap-3">
                  <Star size={24} className="text-amber-500" />
                  <div>
                    <div className="text-xs text-amber-700">คะแนนรวม</div>
                    <div className="text-2xl font-bold text-amber-800">{overall}/10</div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">ระดับเกรด</label>
                    <select className="input" value={scoring.gradeLabel} onChange={(e) => setScoring((s) => ({ ...s, gradeLabel: e.target.value }))}>
                      {['Premium', 'A', 'B', 'C'].map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">คำแนะนำ / Review</label>
                    <textarea
                      rows={3}
                      className="input"
                      placeholder="เขียนรีวิวเพื่อช่วยผู้ซื้อออนไลน์..."
                      value={scoring.recommendation}
                      onChange={(e) => setScoring((s) => ({ ...s, recommendation: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">URL รูป/วิดีโอ</label>
                    <input type="url" className="input" placeholder="https://..." value={scoring.mediaUrl} onChange={(e) => setScoring((s) => ({ ...s, mediaUrl: e.target.value }))} />
                  </div>
                  <button onClick={submitScoring} disabled={submitting} className="btn-primary w-full">
                    {submitting ? 'กำลังบันทึก...' : '✅ บันทึกคะแนน'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
