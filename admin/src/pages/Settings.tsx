import React, { useState, useEffect } from 'react';
import {
  Store,
  CreditCard,
  Cloud,
  Database,
  Save,
  CheckCircle,
  AlertTriangle,
  Copy,
} from 'lucide-react';
import { apiClient } from '../services/api';

const LIVE_WEBHOOK_URL =
  'https://backend-subair-09s-projects.vercel.app/api/v1/payments/webhook/paystack';

export const Settings: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'store' | 'payments' | 'cloudinary' | 'database'>('store');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [storeSettings, setStoreSettings] = useState({
    storeName: 'ShopEasy',
    tagline: 'Shop Smart. Live Better.',
    supportEmail: 'support@shopeasy.com',
    supportPhone: '+234 800 SHOPEASY',
    standardShippingFee: 2500,
    freeShippingThreshold: 80000,
    taxPercentage: 0,
    currency: 'NGN (₦)',
  });

  const [paymentSettings, setPaymentSettings] = useState({
    gateway: 'Paystack',
    publicKey: '',
    secretKey: '',
    webhookUrl: LIVE_WEBHOOK_URL,
    paystackEnabled: true,
    paystackConfigured: false,
    paystackMode: 'unconfigured' as 'live' | 'test' | 'unconfigured',
  });

  useEffect(() => {
    apiClient
      .get('/settings')
      .then((res) => {
        const s = res.data?.data?.settings;
        if (!s) return;
        setStoreSettings({
          storeName: s.storeName || 'ShopEasy',
          tagline: s.tagline || 'Shop Smart. Live Better.',
          supportEmail: s.supportEmail || s.contactEmail || 'support@shopeasy.com',
          supportPhone: s.supportPhone || s.contactPhone || '+234 800 SHOPEASY',
          standardShippingFee: Math.round((s.standardShippingFeeKobo ?? s.deliveryFeeKobo ?? 250000) / 100),
          freeShippingThreshold: Math.round((s.freeShippingThresholdKobo ?? s.freeDeliveryThresholdKobo ?? 8000000) / 100),
          taxPercentage: s.taxPercentage ?? 0,
          currency: `${s.currency || 'NGN'} (${s.currencySymbol || '₦'})`,
        });
        setPaymentSettings((prev) => ({
          ...prev,
          publicKey: s.paystackPublicKey || '',
          secretKey: s.paystackSecretKey || '',
          paystackEnabled: s.paystackEnabled !== false,
          paystackConfigured: Boolean(s.paystackConfigured),
          paystackMode: s.paystackMode || 'unconfigured',
        }));
      })
      .catch(() => {});
  }, []);

  const handleCopyWebhook = () => {
    navigator.clipboard?.writeText(paymentSettings.webhookUrl).catch(() => {});
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');

    try {
      const payload: any = {
        storeName: storeSettings.storeName,
        tagline: storeSettings.tagline,
        supportEmail: storeSettings.supportEmail,
        supportPhone: storeSettings.supportPhone,
        standardShippingFeeKobo: storeSettings.standardShippingFee * 100,
        freeShippingThresholdKobo: storeSettings.freeShippingThreshold * 100,
        taxPercentage: storeSettings.taxPercentage,
        paystackEnabled: paymentSettings.paystackEnabled,
        paystackPublicKey: paymentSettings.publicKey.trim(),
      };

      if (
        paymentSettings.secretKey.trim() &&
        !paymentSettings.secretKey.includes('••••')
      ) {
        payload.paystackSecretKey = paymentSettings.secretKey.trim();
      }

      const res = await apiClient.put('/settings', payload);
      if (res.data?.success && res.data?.data?.settings) {
        const updated = res.data.data.settings;
        setPaymentSettings((prev) => ({
          ...prev,
          publicKey: updated.paystackPublicKey || prev.publicKey,
          secretKey: updated.paystackSecretKey || prev.secretKey,
          paystackConfigured: Boolean(updated.paystackConfigured),
          paystackMode: updated.paystackMode || 'unconfigured',
        }));
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#15152D] tracking-tight">Settings</h1>
          <p className="text-xs text-[#77778D] font-medium mt-0.5">
            Configure store preferences, Paystack payment gateway, and backend connectivity.
          </p>
        </div>
        {saved && (
          <div className="bg-[#E7F8F0] text-[#19A76B] text-xs font-bold px-3 py-2 rounded-xl flex items-center space-x-1.5 shadow-sm">
            <CheckCircle className="w-4 h-4" />
            <span>Settings saved successfully!</span>
          </div>
        )}
        {errorMsg && (
          <div className="bg-[#FEECEE] text-[#E94B59] text-xs font-bold px-3 py-2 rounded-xl flex items-center space-x-1.5 shadow-sm">
            <AlertTriangle className="w-4 h-4" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center space-x-2 border-b border-[#E8E7F0] pb-2 text-xs font-bold overflow-x-auto">
        {[
          { id: 'store', label: 'Store Profile & Shipping', icon: Store },
          { id: 'payments', label: 'Paystack Gateway', icon: CreditCard },
          { id: 'cloudinary', label: 'Cloudinary Storage', icon: Cloud },
          { id: 'database', label: 'MongoDB Database', icon: Database },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-[#5135ED] text-white shadow-sm'
                  : 'text-[#77778D] hover:text-[#15152D] hover:bg-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl p-6 border border-[#E8E7F0] shadow-soft max-w-2xl text-xs font-semibold space-y-4">
        {activeTab === 'store' && (
          <div className="space-y-4">
            <h3 className="text-sm font-extrabold text-[#15152D] mb-1">General Store Profile</h3>
            <div>
              <label className="block text-[#15152D] mb-1">Store Name</label>
              <input
                type="text"
                value={storeSettings.storeName}
                onChange={(e) => setStoreSettings({ ...storeSettings, storeName: e.target.value })}
                className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
              />
            </div>
            <div>
              <label className="block text-[#15152D] mb-1">Tagline</label>
              <input
                type="text"
                value={storeSettings.tagline}
                onChange={(e) => setStoreSettings({ ...storeSettings, tagline: e.target.value })}
                className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#15152D] mb-1">Support Email</label>
                <input
                  type="email"
                  value={storeSettings.supportEmail}
                  onChange={(e) => setStoreSettings({ ...storeSettings, supportEmail: e.target.value })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>
              <div>
                <label className="block text-[#15152D] mb-1">Support Phone</label>
                <input
                  type="text"
                  value={storeSettings.supportPhone}
                  onChange={(e) => setStoreSettings({ ...storeSettings, supportPhone: e.target.value })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[#15152D] mb-1">Standard Delivery (₦)</label>
                <input
                  type="number"
                  value={storeSettings.standardShippingFee}
                  onChange={(e) => setStoreSettings({ ...storeSettings, standardShippingFee: Number(e.target.value) })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>
              <div>
                <label className="block text-[#15152D] mb-1">Free Delivery Above (₦)</label>
                <input
                  type="number"
                  value={storeSettings.freeShippingThreshold}
                  onChange={(e) => setStoreSettings({ ...storeSettings, freeShippingThreshold: Number(e.target.value) })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>
              <div>
                <label className="block text-[#15152D] mb-1">VAT / Tax (%)</label>
                <input
                  type="number"
                  value={storeSettings.taxPercentage}
                  onChange={(e) => setStoreSettings({ ...storeSettings, taxPercentage: Number(e.target.value) })}
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#15152D]">Paystack Gateway Configuration</h3>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  paymentSettings.paystackConfigured
                    ? 'bg-[#E7F8F0] text-[#19A76B]'
                    : 'bg-[#FFF8E7] text-[#F59E0B]'
                }`}
              >
                {paymentSettings.paystackMode === 'live'
                  ? 'Connected (Live Mode)'
                  : paymentSettings.paystackMode === 'test'
                  ? 'Connected (Test Mode)'
                  : 'Not Configured'}
              </span>
            </div>

            <p className="text-[#77778D] font-medium">
              Enter your Paystack API keys from the Paystack Dashboard (Settings → API Keys & Webhooks). Keys saved here are immediately used by the mobile app checkout.
            </p>

            <div>
              <label className="block text-[#15152D] mb-1">Paystack Public Key</label>
              <input
                type="text"
                placeholder="pk_test_... or pk_live_..."
                value={paymentSettings.publicKey}
                onChange={(e) => setPaymentSettings({ ...paymentSettings, publicKey: e.target.value })}
                className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
              />
            </div>

            <div>
              <label className="block text-[#15152D] mb-1">Paystack Secret Key</label>
              <input
                type="password"
                placeholder="sk_test_... or sk_live_..."
                value={paymentSettings.secretKey}
                onChange={(e) => setPaymentSettings({ ...paymentSettings, secretKey: e.target.value })}
                className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
              />
              <p className="text-[11px] text-[#77778D] mt-1 font-normal">
                Stored securely on the backend. Never exposed to customers.
              </p>
            </div>

            <div>
              <label className="block text-[#15152D] mb-1">Live Paystack Webhook URL</label>
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  readOnly
                  value={paymentSettings.webhookUrl}
                  className="flex-1 bg-gray-100 text-[#77778D] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0]"
                />
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="bg-[#EEEAFE] hover:bg-[#5135ED]/15 text-[#5135ED] font-bold px-3.5 py-2.5 rounded-xl flex items-center space-x-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="text-[11px] text-[#77778D] mt-1 font-normal">
                Paste this URL into your Paystack Dashboard under Webhook URL so payment confirmations sync automatically.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'cloudinary' && (
          <div className="space-y-4">
            <h3 className="text-sm font-extrabold text-[#15152D] mb-1">Cloudinary Storage</h3>
            <div className="p-4 bg-[#E7F8F0] rounded-xl text-[#19A76B] flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>Cloudinary image upload is configured via Backend Environment Variables.</span>
            </div>
          </div>
        )}

        {activeTab === 'database' && (
          <div className="space-y-4">
            <h3 className="text-sm font-extrabold text-[#15152D] mb-1">MongoDB Atlas Connection</h3>
            <div className="p-4 bg-[#E7F8F0] rounded-xl text-[#19A76B] flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>Connected to live MongoDB Atlas cluster via Backend Environment Variables.</span>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#E8E7F0] flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="bg-[#5135ED] hover:bg-[#3925C5] text-white font-bold px-5 py-2.5 rounded-xl shadow-md flex items-center space-x-1.5 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
