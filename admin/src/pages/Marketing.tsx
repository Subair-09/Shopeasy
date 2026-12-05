import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Percent,
  Users,
  ShoppingCart,
  Plus,
  Trash2,
  Tag,
  Gift,
  X,
  RefreshCw,
  CheckCircle,
  PauseCircle,
  Loader2,
} from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { apiClient } from '../services/api';

interface PromotionRecord {
  _id: string;
  code: string;
  description?: string;
  discountPercentage?: number;
  fixedDiscountKobo?: number;
  minOrderValueKobo?: number;
  maxDiscountKobo?: number;
  usageLimit?: number;
  usageCount: number;
  isActive: boolean;
  expiresAt?: string;
  createdAt?: string;
}

interface MarketingMetrics {
  totalPromotions: number;
  activePromotions: number;
  totalRedemptions: number;
  marketingSalesNaira: number;
  promoOrdersCount: number;
}

const EMPTY_METRICS: MarketingMetrics = {
  totalPromotions: 0,
  activePromotions: 0,
  totalRedemptions: 0,
  marketingSalesNaira: 0,
  promoOrdersCount: 0,
};

export const Marketing: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'All' | 'Active' | 'Inactive'>('All');
  const [promotions, setPromotions] = useState<PromotionRecord[]>([]);
  const [metrics, setMetrics] = useState<MarketingMetrics>(EMPTY_METRICS);
  const [loading, setLoading] = useState<boolean>(true);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [formData, setFormData] = useState({
    code: '',
    description: '',
    discountType: 'percentage' as 'percentage' | 'fixed',
    discountValue: '',
    minOrderValueNaira: '',
    usageLimit: '',
    expiresAt: '',
  });

  useEffect(() => {
    fetchPromotions();
  }, []);

  const fetchPromotions = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/promotions');
      if (res.data?.success && res.data?.data) {
        setPromotions(res.data.data.promotions || []);
        if (res.data.data.metrics) {
          setMetrics(res.data.data.metrics);
        } else {
          setMetrics(EMPTY_METRICS);
        }
      } else {
        setPromotions([]);
        setMetrics(EMPTY_METRICS);
      }
    } catch {
      setPromotions([]);
      setMetrics(EMPTY_METRICS);
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const code = formData.code.trim().toUpperCase();
    const val = Number(formData.discountValue);

    if (!code) {
      setFormError('Promo code is required.');
      return;
    }
    if (!Number.isFinite(val) || val <= 0) {
      setFormError('Discount value must be greater than 0.');
      return;
    }
    if (formData.discountType === 'percentage' && val > 100) {
      setFormError('Percentage discount cannot exceed 100%.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post('/promotions', {
        code,
        description: formData.description.trim(),
        discountType: formData.discountType,
        discountValue: val,
        minOrderValueNaira: formData.minOrderValueNaira ? Number(formData.minOrderValueNaira) : 0,
        usageLimit: formData.usageLimit ? Number(formData.usageLimit) : undefined,
        expiresAt: formData.expiresAt || undefined,
      });
      setModalOpen(false);
      setFormData({
        code: '',
        description: '',
        discountType: 'percentage',
        discountValue: '',
        minOrderValueNaira: '',
        usageLimit: '',
        expiresAt: '',
      });
      await fetchPromotions();
    } catch (err: any) {
      setFormError(err.response?.data?.message || 'Failed to create promotion.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (id: string) => {
    try {
      await apiClient.patch(`/promotions/${id}/toggle`);
      await fetchPromotions();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update promotion status.');
    }
  };

  const handleDelete = async (id: string, code: string) => {
    if (!confirm(`Delete promotion code "${code}"?`)) return;
    try {
      await apiClient.delete(`/promotions/${id}`);
      await fetchPromotions();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete promotion.');
    }
  };

  const formatDiscount = (promo: PromotionRecord) => {
    if (promo.discountPercentage) return `${promo.discountPercentage}% Off`;
    if (promo.fixedDiscountKobo) return `₦${Math.round(promo.fixedDiscountKobo / 100).toLocaleString()} Off`;
    return '—';
  };

  const formatExpiry = (dateStr?: string) => {
    if (!dateStr) return 'No expiry';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const filteredPromotions = promotions.filter((p) => {
    if (activeTab === 'Active') return p.isActive;
    if (activeTab === 'Inactive') return !p.isActive;
    return true;
  });

  const activePromosList = promotions.filter((p) => p.isActive);

  return (
    <div className="space-y-6">
      {/* ===================== PAGE HEADER ===================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#15152D] tracking-tight">Marketing</h1>
          <p className="text-xs text-[#77778D] font-medium mt-0.5">
            Real promotions and discount codes stored in the ShopEasy database.
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <button
            onClick={fetchPromotions}
            className="bg-white hover:bg-[#F7F7FC] text-[#15152D] font-bold text-xs px-3.5 py-2.5 rounded-xl border border-[#E8E7F0] flex items-center space-x-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5135ED] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => {
              setFormError('');
              setModalOpen(true);
            }}
            className="bg-[#5135ED] hover:bg-[#3925C5] text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md shadow-[#5135ED]/20 flex items-center space-x-1.5 transition-transform active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Create Promotion</span>
          </button>
        </div>
      </div>

      {/* ===================== 4 METRICS CARDS (LIVE DATABASE DATA) ===================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center shrink-0">
              <Megaphone className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Total Promotions</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : metrics.totalPromotions.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#5135ED] mt-0.5">In database</p>
            </div>
          </div>
          <Sparkline color="purple" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#E7F8F0] text-[#10B981] flex items-center justify-center shrink-0">
              <Percent className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Active Promotions</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : metrics.activePromotions.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#19A76B] mt-0.5">Live in mobile app</p>
            </div>
          </div>
          <Sparkline color="green" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EBF3FF] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Code Redemptions</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : metrics.totalRedemptions.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#3B82F6] mt-0.5">Total uses</p>
            </div>
          </div>
          <Sparkline color="blue" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF8E7] text-[#F59E0B] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Promo Orders Sales</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : `₦${metrics.marketingSalesNaira.toLocaleString()}`}
              </h3>
              <p className="text-[11px] font-bold text-[#F59E0B] mt-0.5">
                {metrics.promoOrdersCount} promo {metrics.promoOrdersCount === 1 ? 'order' : 'orders'}
              </p>
            </div>
          </div>
          <Sparkline color="orange" />
        </div>
      </div>

      {/* ===================== ACTIVE PROMOTIONAL CAMPAIGNS ===================== */}
      <div className="bg-white rounded-2xl p-6 border border-[#E8E7F0] shadow-soft">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <Megaphone className="w-4 h-4 text-[#5135ED]" />
            <h3 className="font-extrabold text-base text-[#15152D]">Active Campaigns</h3>
          </div>
          <span className="text-xs font-semibold text-[#77778D]">
            {activePromosList.length} active
          </span>
        </div>

        {!loading && activePromosList.length === 0 ? (
          <div className="py-10 px-6 bg-[#F7F7FC] rounded-2xl border border-dashed border-[#E8E7F0] text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center mx-auto mb-3">
              <Gift className="w-6 h-6" />
            </div>
            <h4 className="font-extrabold text-sm text-[#15152D]">No active campaigns yet</h4>
            <p className="text-xs text-[#77778D] mt-1 max-w-sm mx-auto">
              Create a real discount code or promotional campaign to display it here and activate it for customers in the mobile app.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activePromosList.map((promo) => (
              <div
                key={promo._id}
                className="bg-gradient-to-r from-[#5135ED] to-[#3925C5] rounded-2xl p-4 text-white flex items-center justify-between gap-4 shadow-md"
              >
                <div className="flex items-center space-x-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-md flex flex-col items-center justify-center text-center shrink-0 p-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-white/80">Code</span>
                    <span className="text-[11px] font-black text-[#FFC928] truncate max-w-[48px]">
                      {formatDiscount(promo)}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-extrabold text-sm text-white">{promo.code}</h4>
                      <span className="bg-[#19A76B] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                        Active
                      </span>
                    </div>
                    <p className="text-xs text-white/80 mt-0.5">
                      {promo.description || `${formatDiscount(promo)} discount code`}
                    </p>
                    <p className="text-[11px] text-white/75 font-semibold mt-1.5">
                      Used {promo.usageCount || 0} time(s) • Ends: {formatExpiry(promo.expiresAt)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ===================== PROMOTIONS TABLE ===================== */}
      <div className="bg-white rounded-2xl border border-[#E8E7F0] shadow-soft overflow-hidden">
        <div className="p-5 border-b border-[#E8E7F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Tag className="w-4 h-4 text-[#5135ED]" />
            <h3 className="font-extrabold text-base text-[#15152D]">Discount Codes & Promotions</h3>
          </div>
          <div className="flex items-center space-x-2 text-xs font-bold">
            {(['All', 'Active', 'Inactive'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 rounded-xl transition-colors ${
                  activeTab === tab
                    ? 'bg-[#5135ED] text-white'
                    : 'bg-[#F7F7FC] text-[#77778D] hover:text-[#15152D]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F7FC] text-[#77778D] font-bold border-b border-[#E8E7F0]">
              <tr>
                <th className="p-4">Code</th>
                <th className="p-4">Discount</th>
                <th className="p-4">Min Order</th>
                <th className="p-4">Redemptions</th>
                <th className="p-4">Valid Until</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E7F0]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-[#77778D]">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#5135ED]" />
                  </td>
                </tr>
              ) : filteredPromotions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center mx-auto mb-3">
                      <Tag className="w-6 h-6" />
                    </div>
                    <h4 className="font-extrabold text-sm text-[#15152D]">No promotions found</h4>
                    <p className="text-xs text-[#77778D] mt-1 max-w-sm mx-auto">
                      Click <strong>Create Promotion</strong> to add your first live discount code.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredPromotions.map((promo) => (
                  <tr key={promo._id} className="hover:bg-gray-50/60">
                    <td className="p-4">
                      <p className="font-extrabold text-[#5135ED]">{promo.code}</p>
                      {promo.description && (
                        <p className="text-[11px] text-[#77778D] truncate max-w-[200px]">{promo.description}</p>
                      )}
                    </td>
                    <td className="p-4 font-bold text-[#15152D]">{formatDiscount(promo)}</td>
                    <td className="p-4 text-[#77778D] font-medium">
                      ₦{Math.round((promo.minOrderValueKobo || 0) / 100).toLocaleString()}
                    </td>
                    <td className="p-4 text-[#15152D] font-bold">
                      {promo.usageCount || 0}
                      {promo.usageLimit ? ` / ${promo.usageLimit}` : ''}
                    </td>
                    <td className="p-4 text-[#77778D] font-medium">{formatExpiry(promo.expiresAt)}</td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          promo.isActive ? 'bg-[#E7F8F0] text-[#19A76B]' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5" />
                        {promo.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleToggleStatus(promo._id)}
                          title={promo.isActive ? 'Deactivate' : 'Activate'}
                          className="text-[#5135ED] hover:bg-[#EEEAFE] p-1.5 rounded-lg transition-colors"
                        >
                          {promo.isActive ? (
                            <PauseCircle className="w-4 h-4" />
                          ) : (
                            <CheckCircle className="w-4 h-4 text-[#19A76B]" />
                          )}
                        </button>
                        <button
                          onClick={() => handleDelete(promo._id, promo.code)}
                          title="Delete"
                          className="text-[#E94B59] hover:bg-[#FEECEE] p-1.5 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-[#E8E7F0] flex items-center justify-between text-xs text-[#77778D] font-semibold">
          <p>
            Showing <strong className="text-[#15152D] font-bold">{filteredPromotions.length}</strong> of{' '}
            <strong className="text-[#15152D] font-bold">{promotions.length}</strong> promotion(s)
          </p>
          <span className="text-[11px] text-[#77778D]">Database synchronized</span>
        </div>
      </div>

      {/* ===================== CREATE PROMOTION MODAL ===================== */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E8E7F0]">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#E8E7F0] mb-4">
              <h3 className="font-extrabold text-base text-[#15152D]">Create Promotion Code</h3>
              <button onClick={() => setModalOpen(false)} className="text-[#77778D] hover:text-[#15152D]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 p-3 rounded-xl bg-[#FEECEE] text-[#E94B59] text-xs font-bold">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreatePromotion} className="space-y-3.5 text-xs font-semibold">
              <div>
                <label className="block text-[#15152D] mb-1">Promo Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SAVE10"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] uppercase focus:outline-none focus:border-[#5135ED]"
                />
              </div>

              <div>
                <label className="block text-[#15152D] mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. 10% off orders above ₦20,000"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#15152D] mb-1">Discount Type</label>
                  <select
                    value={formData.discountType}
                    onChange={(e) =>
                      setFormData({ ...formData, discountType: e.target.value as 'percentage' | 'fixed' })
                    }
                    className="w-full bg-[#F7F7FC] rounded-xl px-3 py-2.5 border border-[#E8E7F0]"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₦)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#15152D] mb-1">
                    {formData.discountType === 'percentage' ? 'Percent (%)' : 'Amount (₦)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={formData.discountType === 'percentage' ? 100 : undefined}
                    value={formData.discountValue}
                    onChange={(e) => setFormData({ ...formData, discountValue: e.target.value })}
                    className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#15152D] mb-1">Min Order (₦)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="0"
                    value={formData.minOrderValueNaira}
                    onChange={(e) => setFormData({ ...formData, minOrderValueNaira: e.target.value })}
                    className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                  />
                </div>
                <div>
                  <label className="block text-[#15152D] mb-1">Usage Limit (Optional)</label>
                  <input
                    type="number"
                    min={1}
                    placeholder="Unlimited"
                    value={formData.usageLimit}
                    onChange={(e) => setFormData({ ...formData, usageLimit: e.target.value })}
                    className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#15152D] mb-1">Expiry Date (Optional)</label>
                <input
                  type="date"
                  value={formData.expiresAt}
                  onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#E8E7F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E8E7F0] text-[#77778D] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#5135ED] text-white font-bold hover:bg-[#3925C5] disabled:opacity-60"
                >
                  {submitting ? 'Creating...' : 'Create Promotion'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
