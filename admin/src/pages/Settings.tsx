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
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { apiClient } from '../services/api';

const LIVE_WEBHOOK_URL =
  'https://backend-subair-09s-projects.vercel.app/api/v1/payments/webhook/paystack';

export const Settings: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'store' | 'payments' | 'cloudinary' | 'database'>('store');
  const [loading, setLoading] = useState(true);
  const [savedMessage, setSavedMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showSecretKey, setShowSecretKey] = useState(false);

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
    secretKeyMasked: '',
    webhookUrl: LIVE_WEBHOOK_URL,
    paystackEnabled: true,
    paystackConfigured: false,
    paystackMode: 'unconfigured' as 'live' | 'test' | 'unconfigured',
    paystackKeySource: 'none' as 'env' | 'database' | 'none',
    hasDbSecretKey: false,
    enforceEnvOnlyPaystack: false,
  });
  const [clearingDbKey, setClearingDbKey] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/settings');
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
        secretKey: '',
        secretKeyMasked: s.paystackSecretKeyMasked || '',
        paystackEnabled: s.paystackEnabled !== false,
        paystackConfigured: Boolean(s.paystackConfigured),
        paystackMode: s.paystackMode || 'unconfigured',
        paystackKeySource: s.paystackKeySource || 'none',
        hasDbSecretKey: Boolean(s.hasDbSecretKey),
        enforceEnvOnlyPaystack: Boolean(s.enforceEnvOnlyPaystack),
      }));
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Unable to load settings from backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleCopyWebhook = () => {
    navigator.clipboard?.writeText(paymentSettings.webhookUrl).catch(() => {});
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const handleClearDbSecretKey = async () => {
    if (
      !confirm(
        'Remove Paystack Secret Key from MongoDB? Recommended after setting PAYSTACK_SECRET_KEY in Vercel Environment Variables.'
      )
    ) {
      return;
    }
    setClearingDbKey(true);
    setErrorMsg('');
    setSavedMessage('');
    try {
      const res = await apiClient.delete('/settings/paystack-db-key');
      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        setPaymentSettings((prev) => ({
          ...prev,
          secretKey: '',
          secretKeyMasked: d.paystackSecretKeyMasked || '',
          paystackConfigured: Boolean(d.paystackConfigured),
          paystackMode: d.paystackMode || 'unconfigured',
          paystackKeySource: d.paystackKeySource || 'none',
          hasDbSecretKey: false,
        }));
        setSavedMessage(res.data.message || 'Database Paystack Secret Key cleared.');
      }
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to clear Paystack Secret Key from database.');
    } finally {
      setClearingDbKey(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMessage('');

    const trimmedPub = paymentSettings.publicKey.trim();
    const trimmedSec = paymentSettings.secretKey.trim();

    if (activeTab === 'payments') {
      if (trimmedPub && !trimmedPub.startsWith('pk_test_') && !trimmedPub.startsWith('pk_live_')) {
        setErrorMsg('Public Key must start with pk_test_ or pk_live_. Check that you did not paste the Secret Key here.');
        return;
      }
      if (trimmedSec && !trimmedSec.startsWith('sk_test_') && !trimmedSec.startsWith('sk_live_')) {
        setErrorMsg('Secret Key must start with sk_test_ or sk_live_. Check that you did not paste the Public Key here.');
        return;
      }
      if (!trimmedPub && !trimmedSec && !paymentSettings.paystackConfigured) {
        setErrorMsg('Please enter your Paystack Public Key and Secret Key before saving.');
        return;
      }
    }

    setSaving(true);

    try {
      let payload: Record<string, any> = {};

      if (activeTab === 'payments') {
        payload = {
          paystackEnabled: paymentSettings.paystackEnabled,
          paystackPublicKey: trimmedPub,
        };
        if (trimmedSec) {
          payload.paystackSecretKey = trimmedSec;
        }
      } else {
        payload = {
          storeName: storeSettings.storeName,
          tagline: storeSettings.tagline,
          supportEmail: storeSettings.supportEmail,
          supportPhone: storeSettings.supportPhone,
          standardShippingFeeKobo: storeSettings.standardShippingFee * 100,
          freeShippingThresholdKobo: storeSettings.freeShippingThreshold * 100,
          taxPercentage: storeSettings.taxPercentage,
        };
      }

      const res = await apiClient.put('/settings', payload);
      if (res.data?.success && res.data?.data?.settings) {
        const updated = res.data.data.settings;
        setPaymentSettings((prev) => ({
          ...prev,
          publicKey: updated.paystackPublicKey || '',
          secretKey: '',
          secretKeyMasked: updated.paystackSecretKeyMasked || '',
          paystackConfigured: Boolean(updated.paystackConfigured),
          paystackMode: updated.paystackMode || 'unconfigured',
          paystackKeySource: updated.paystackKeySource || 'none',
          hasDbSecretKey: Boolean(updated.hasDbSecretKey),
          enforceEnvOnlyPaystack: Boolean(updated.enforceEnvOnlyPaystack),
        }));
        setShowSecretKey(false);
        setSavedMessage(
          activeTab === 'payments'
            ? updated.paystackConfigured
              ? `Paystack keys saved! Connected in ${updated.paystackMode === 'live' ? 'Live' : 'Test'} Mode.`
              : 'Paystack Public Key saved! Add your Secret Key (sk_test_... or sk_live_...) to activate checkout.'
            : 'Store settings saved successfully!'
        );
        setTimeout(() => setSavedMessage(''), 5000);
      } else {
        setErrorMsg(res.data?.message || 'Unexpected response while saving settings.');
      }
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to save settings. Please try again.');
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
        {savedMessage && (
          <div className="bg-[#E7F8F0] text-[#19A76B] text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center space-x-2 shadow-sm border border-[#19A76B]/20">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{savedMessage}</span>
          </div>
        )}
        {errorMsg && (
          <div className="bg-[#FEECEE] text-[#E94B59] text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center space-x-2 shadow-sm border border-[#E94B59]/20">
            <AlertTriangle className="w-4 h-4 shrink-0" />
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
              type="button"
              onClick={() => {
                setErrorMsg('');
                setActiveTab(tab.id as any);
              }}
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
        {loading ? (
          <div className="py-10 flex items-center justify-center space-x-2 text-[#77778D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#5135ED]" />
            <span>Loading settings from database...</span>
          </div>
        ) : (
          <>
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
                  For maximum production isolation, store <code className="bg-[#F7F7FC] px-1 rounded">PAYSTACK_SECRET_KEY</code> in Vercel Environment Variables (takes priority). Keys saved below are encrypted at rest with AES-256-GCM.
                </p>

                <div className="p-3 rounded-xl bg-[#F7F7FC] border border-[#E8E7F0] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px]">
                    <span className="text-[#77778D]">Active Key Source: </span>
                    <strong className="text-[#15152D]">
                      {paymentSettings.paystackKeySource === 'env'
                        ? 'Vercel Environment Variables (Isolated)'
                        : paymentSettings.paystackKeySource === 'database'
                        ? 'MongoDB Atlas (AES-256-GCM Encrypted)'
                        : 'None Configured'}
                    </strong>
                  </div>
                  {paymentSettings.hasDbSecretKey && (
                    <button
                      type="button"
                      onClick={handleClearDbSecretKey}
                      disabled={clearingDbKey}
                      className="text-[11px] font-bold text-[#E94B59] bg-[#FEECEE] hover:bg-[#E94B59] hover:text-white px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {clearingDbKey ? 'Clearing...' : 'Clear Secret Key from DB'}
                    </button>
                  )}
                </div>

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
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[#15152D]">Paystack Secret Key</label>
                    {paymentSettings.secretKeyMasked && (
                      <span className="text-[11px] font-bold text-[#19A76B] bg-[#E7F8F0] px-2 py-0.5 rounded-md">
                        Saved: {paymentSettings.secretKeyMasked}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showSecretKey ? 'text' : 'password'}
                      placeholder={
                        paymentSettings.secretKeyMasked
                          ? 'Enter a new sk_test_... or sk_live_... key to replace'
                          : 'sk_test_... or sk_live_...'
                      }
                      value={paymentSettings.secretKey}
                      onChange={(e) => setPaymentSettings({ ...paymentSettings, secretKey: e.target.value })}
                      className="w-full bg-[#F7F7FC] rounded-xl pl-3.5 pr-10 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecretKey((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#77778D] hover:text-[#15152D]"
                    >
                      {showSecretKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#77778D] mt-1 font-normal">
                    {paymentSettings.secretKeyMasked
                      ? 'Leave blank to keep your currently saved secret key, or paste a new one to update it.'
                      : 'Stored securely on the backend. Never exposed to customers.'}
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

            {(activeTab === 'store' || activeTab === 'payments') && (
              <div className="pt-3 border-t border-[#E8E7F0] flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#5135ED] hover:bg-[#3925C5] text-white font-bold px-5 py-2.5 rounded-xl shadow-md flex items-center space-x-1.5 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Saving...'
                      : activeTab === 'payments'
                      ? 'Save Paystack Keys'
                      : 'Save Settings'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </form>
    </div>
  );
};
