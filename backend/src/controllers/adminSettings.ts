import { Request, Response } from 'express';
import { StoreSettings } from '../models/StoreSettings';
import { Promotion } from '../models/Promotion';
import { Order } from '../models/Order';
import { AuditLog } from '../models/AuditLog';
import { recordAuditLog } from '../utils/audit';
import { PaystackService } from '../services/paystack';
import { encryptSecret } from '../utils/crypto';
import { ENV } from '../config/env';

const maskSecretKey = (key?: string): string => {
  if (!key || key.length < 12) return '';
  return `${key.slice(0, 8)}••••••••${key.slice(-4)}`;
};

export const adminGetSettings = async (_req: Request, res: Response): Promise<void> => {
  try {
    let settings = await StoreSettings.findOne();
    if (!settings) {
      settings = await StoreSettings.create({
        storeName: 'ShopEasy',
        tagline: 'Shop Smart. Live Better.',
        contactEmail: 'support@shopeasy.com',
        contactPhone: '+234 800 SHOPEASY',
        supportEmail: 'support@shopeasy.com',
        supportPhone: '+234 800 SHOPEASY',
        currency: 'NGN',
        currencySymbol: '₦',
        deliveryFeeKobo: 250000,
        standardShippingFeeKobo: 250000,
        freeDeliveryThresholdKobo: 8000000,
        freeShippingThresholdKobo: 8000000,
        taxPercentage: 0,
      });
    }

    const paystack = await PaystackService.getActiveKeys();
    const settingsObj: any = settings.toObject();
    // Never expose raw secret key — return masked preview & live status
    settingsObj.paystackSecretKey = '';
    settingsObj.paystackSecretKeyMasked = paystack.configured ? maskSecretKey(paystack.secretKey) : '';
    settingsObj.paystackPublicKey = paystack.publicKey || settingsObj.paystackPublicKey || '';
    settingsObj.paystackConfigured = paystack.configured;
    settingsObj.paystackMode = paystack.mode;
    settingsObj.paystackKeySource = paystack.source;
    settingsObj.hasDbSecretKey = paystack.hasDbSecretKey;
    settingsObj.enforceEnvOnlyPaystack = ENV.ENFORCE_ENV_ONLY_PAYSTACK;

    res.json({ success: true, data: { settings: settingsObj } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminUpdateSettings = async (req: any, res: Response): Promise<void> => {
  try {
    const payload: Record<string, any> = {};

    const allowedFields = [
      'storeName',
      'tagline',
      'storeLogo',
      'description',
      'contactEmail',
      'contactPhone',
      'supportEmail',
      'supportPhone',
      'storeAddress',
      'currency',
      'currencySymbol',
      'deliveryFeeKobo',
      'standardShippingFeeKobo',
      'freeDeliveryThresholdKobo',
      'freeShippingThresholdKobo',
      'taxPercentage',
      'codEnabled',
      'isOpen',
      'paystackEnabled',
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        payload[field] = req.body[field];
      }
    }

    // Validate & handle Paystack Public Key
    if (req.body.paystackPublicKey !== undefined) {
      const pub = String(req.body.paystackPublicKey).trim();
      if (pub && !pub.startsWith('pk_test_') && !pub.startsWith('pk_live_')) {
        res.status(400).json({
          success: false,
          message: 'Invalid Paystack Public Key. It must start with pk_test_ or pk_live_.',
        });
        return;
      }
      payload.paystackPublicKey = pub;
    }

    // Validate & handle Paystack Secret Key (encrypt with AES-256-GCM before storing in MongoDB)
    if (req.body.paystackSecretKey !== undefined) {
      const sec = String(req.body.paystackSecretKey).trim();
      if (sec && !sec.includes('••••')) {
        if (ENV.ENFORCE_ENV_ONLY_PAYSTACK) {
          res.status(400).json({
            success: false,
            message:
              'Database Paystack key storage is disabled in production (ENFORCE_ENV_ONLY_PAYSTACK=true). Set PAYSTACK_SECRET_KEY in Vercel Environment Variables.',
          });
          return;
        }
        if (!sec.startsWith('sk_test_') && !sec.startsWith('sk_live_')) {
          res.status(400).json({
            success: false,
            message: 'Invalid Paystack Secret Key. It must start with sk_test_ or sk_live_.',
          });
          return;
        }
        payload.paystackSecretKey = encryptSecret(sec);
      }
    }

    // Keep legacy & canonical shipping fields synchronized
    if (payload.standardShippingFeeKobo !== undefined) {
      payload.deliveryFeeKobo = payload.standardShippingFeeKobo;
    }
    if (payload.freeShippingThresholdKobo !== undefined) {
      payload.freeDeliveryThresholdKobo = payload.freeShippingThresholdKobo;
    }
    if (payload.supportEmail !== undefined) {
      payload.contactEmail = payload.supportEmail;
    }
    if (payload.supportPhone !== undefined) {
      payload.contactPhone = payload.supportPhone;
    }

    const existing = await StoreSettings.findOne();
    let settings;
    if (!existing) {
      settings = await StoreSettings.create(payload);
    } else {
      settings = await StoreSettings.findByIdAndUpdate(
        existing._id,
        { $set: payload },
        { new: true, runValidators: true }
      );
    }

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email,
      action: 'Update Store Settings',
      targetResource: 'StoreSettings',
      description: 'Updated store configuration and Paystack payment settings',
    });

    const paystack = await PaystackService.getActiveKeys();
    const settingsObj: any = settings ? settings.toObject() : {};
    settingsObj.paystackSecretKey = '';
    settingsObj.paystackSecretKeyMasked = paystack.configured ? maskSecretKey(paystack.secretKey) : '';
    settingsObj.paystackPublicKey = paystack.publicKey || settingsObj.paystackPublicKey || '';
    settingsObj.paystackConfigured = paystack.configured;
    settingsObj.paystackMode = paystack.mode;
    settingsObj.paystackKeySource = paystack.source;
    settingsObj.hasDbSecretKey = paystack.hasDbSecretKey;
    settingsObj.enforceEnvOnlyPaystack = ENV.ENFORCE_ENV_ONLY_PAYSTACK;

    res.json({
      success: true,
      message: 'Store settings updated successfully',
      data: { settings: settingsObj },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/v1/admin/settings/paystack-db-key
 * Clears paystackSecretKey from MongoDB StoreSettings so secrets live exclusively in host env vars.
 */
export const adminClearPaystackDbKey = async (req: any, res: Response): Promise<void> => {
  try {
    await StoreSettings.updateMany({}, { $set: { paystackSecretKey: '' } });

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email || 'admin',
      action: 'Clear DB Paystack Secret Key',
      targetResource: 'StoreSettings',
      description: 'Cleared Paystack Secret Key from MongoDB for environment-only isolation',
    });

    const paystack = await PaystackService.getActiveKeys();
    res.json({
      success: true,
      message:
        paystack.source === 'env'
          ? 'Paystack Secret Key removed from MongoDB. Now using Vercel Environment Variables exclusively.'
          : 'Paystack Secret Key removed from MongoDB. Set PAYSTACK_SECRET_KEY in Vercel Environment Variables to activate checkout.',
      data: {
        paystackConfigured: paystack.configured,
        paystackMode: paystack.mode,
        paystackKeySource: paystack.source,
        hasDbSecretKey: false,
        paystackSecretKeyMasked: paystack.configured ? maskSecretKey(paystack.secretKey) : '',
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminGetPromotions = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [promotions, promoOrders] = await Promise.all([
      Promotion.find().sort({ createdAt: -1 }),
      Order.find({ discountKobo: { $gt: 0 }, orderStatus: { $ne: 'Cancelled' } }).select(
        'totalKobo discountKobo paymentStatus createdAt'
      ),
    ]);

    const now = new Date();
    const activeCount = promotions.filter(
      (p) => p.isActive && (!p.expiresAt || new Date(p.expiresAt) >= now)
    ).length;
    const totalRedemptions = promotions.reduce((acc, p) => acc + (p.usageCount || 0), 0);
    const marketingRevenueKobo = promoOrders
      .filter((o) => o.paymentStatus === 'Paid')
      .reduce((acc, o) => acc + (o.totalKobo || 0), 0);

    res.json({
      success: true,
      data: {
        promotions,
        metrics: {
          totalPromotions: promotions.length,
          activePromotions: activeCount,
          totalRedemptions,
          marketingSalesNaira: Math.round(marketingRevenueKobo / 100),
          promoOrdersCount: promoOrders.length,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminCreatePromotion = async (req: any, res: Response): Promise<void> => {
  try {
    const {
      code,
      description = '',
      discountType = 'percentage',
      discountValue,
      minOrderValueNaira = 0,
      maxDiscountNaira,
      usageLimit,
      expiresAt,
    } = req.body;

    if (!code || !String(code).trim()) {
      res.status(400).json({ success: false, message: 'Promotion code is required' });
      return;
    }

    const normalizedCode = String(code).trim().toUpperCase();
    const numValue = Number(discountValue);
    if (!Number.isFinite(numValue) || numValue <= 0) {
      res.status(400).json({ success: false, message: 'Discount value must be greater than 0' });
      return;
    }

    if (discountType === 'percentage' && numValue > 100) {
      res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 100%' });
      return;
    }

    const existing = await Promotion.findOne({ code: normalizedCode });
    if (existing) {
      res.status(400).json({ success: false, message: 'Promotion code already exists' });
      return;
    }

    const promoData: any = {
      code: normalizedCode,
      description: String(description || '').trim(),
      minOrderValueKobo: Math.max(0, Math.round(Number(minOrderValueNaira || 0) * 100)),
      usageCount: 0,
      isActive: true,
      expiresAt: expiresAt ? new Date(expiresAt) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    };

    if (discountType === 'fixed') {
      promoData.fixedDiscountKobo = Math.round(numValue * 100);
    } else {
      promoData.discountPercentage = numValue;
    }

    if (maxDiscountNaira && Number(maxDiscountNaira) > 0) {
      promoData.maxDiscountKobo = Math.round(Number(maxDiscountNaira) * 100);
    }

    if (usageLimit && Number(usageLimit) > 0) {
      promoData.usageLimit = Math.round(Number(usageLimit));
    }

    const promo = await Promotion.create(promoData);

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email,
      action: 'Create Promotion',
      targetResource: 'Promotion',
      targetId: promo._id.toString(),
      description: `Created promotion code ${promo.code}`,
    });

    res.status(201).json({
      success: true,
      message: 'Promotion created successfully',
      data: { promotion: promo },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminTogglePromotionStatus = async (req: any, res: Response): Promise<void> => {
  try {
    const promo = await Promotion.findById(req.params.id);
    if (!promo) {
      res.status(404).json({ success: false, message: 'Promotion not found' });
      return;
    }

    promo.isActive = !promo.isActive;
    await promo.save();

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email,
      action: promo.isActive ? 'Activate Promotion' : 'Deactivate Promotion',
      targetResource: 'Promotion',
      targetId: promo._id.toString(),
      description: `Promotion ${promo.code} set to ${promo.isActive ? 'Active' : 'Inactive'}`,
    });

    res.json({
      success: true,
      message: `Promotion ${promo.code} is now ${promo.isActive ? 'Active' : 'Inactive'}`,
      data: { promotion: promo },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminDeletePromotion = async (req: any, res: Response): Promise<void> => {
  try {
    const promo = await Promotion.findByIdAndDelete(req.params.id);
    if (!promo) {
      res.status(404).json({ success: false, message: 'Promotion not found' });
      return;
    }

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email,
      action: 'Delete Promotion',
      targetResource: 'Promotion',
      targetId: promo._id.toString(),
      description: `Deleted promotion code ${promo.code}`,
    });

    res.json({
      success: true,
      message: 'Promotion deleted successfully',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminGetAuditLogs = async (req: Request, res: Response): Promise<void> => {
  try {
    const { page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 20;

    const total = await AuditLog.countDocuments();
    const logs = await AuditLog.find()
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    res.json({
      success: true,
      data: {
        logs,
        pagination: {
          total,
          page: pageNum,
          pages: Math.ceil(total / limitNum) || 1,
          limit: limitNum,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
