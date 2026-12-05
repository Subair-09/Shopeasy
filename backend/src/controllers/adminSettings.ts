import { Request, Response } from 'express';
import { StoreSettings } from '../models/StoreSettings';
import { Promotion } from '../models/Promotion';
import { AuditLog } from '../models/AuditLog';
import { recordAuditLog } from '../utils/audit';
import { PaystackService } from '../services/paystack';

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
    // Never leak raw secret key to admin client — return masked indicator & status
    settingsObj.paystackSecretKey = paystack.configured ? '••••••••••••••••••••••••••••••••' : '';
    settingsObj.paystackPublicKey = paystack.publicKey || settingsObj.paystackPublicKey || '';
    settingsObj.paystackConfigured = paystack.configured;
    settingsObj.paystackMode = paystack.mode;

    res.json({ success: true, data: { settings: settingsObj } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminUpdateSettings = async (req: any, res: Response): Promise<void> => {
  try {
    const payload = { ...req.body };

    // Do not overwrite saved secret key with masked dots
    if (
      typeof payload.paystackSecretKey === 'string' &&
      (payload.paystackSecretKey.includes('••••') || payload.paystackSecretKey.trim() === '')
    ) {
      delete payload.paystackSecretKey;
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

    let settings = await StoreSettings.findOne();
    if (!settings) {
      settings = new StoreSettings(payload);
    } else {
      Object.assign(settings, payload);
    }

    await settings.save();

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email,
      action: 'Update Store Settings',
      targetResource: 'StoreSettings',
      description: 'Updated store configuration and payment settings',
    });

    const paystack = await PaystackService.getActiveKeys();
    const settingsObj: any = settings.toObject();
    settingsObj.paystackSecretKey = paystack.configured ? '••••••••••••••••••••••••••••••••' : '';
    settingsObj.paystackPublicKey = paystack.publicKey || settingsObj.paystackPublicKey || '';
    settingsObj.paystackConfigured = paystack.configured;
    settingsObj.paystackMode = paystack.mode;

    res.json({
      success: true,
      message: 'Store settings updated successfully',
      data: { settings: settingsObj },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminGetPromotions = async (_req: Request, res: Response): Promise<void> => {
  try {
    const promotions = await Promotion.find().sort({ createdAt: -1 });
    res.json({ success: true, data: { promotions } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const adminCreatePromotion = async (req: any, res: Response): Promise<void> => {
  try {
    const { code, discountType, discountValue, minimumSpendKobo, expiresAt, maxUses } = req.body;

    const existing = await Promotion.findOne({ code: code.toUpperCase() });
    if (existing) {
      res.status(400).json({ success: false, message: 'Promotion code already exists' });
      return;
    }

    const promo = await Promotion.create({
      code: code.toUpperCase(),
      discountType,
      discountValue,
      minimumSpendKobo: minimumSpendKobo || 0,
      expiresAt: expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      maxUses: maxUses || 100,
      usedCount: 0,
      isActive: true,
    });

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
