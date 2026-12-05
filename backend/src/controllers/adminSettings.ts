import { Request, Response } from 'express';
import { StoreSettings } from '../models/StoreSettings';
import { Promotion } from '../models/Promotion';
import { AuditLog } from '../models/AuditLog';
import { recordAuditLog } from '../utils/audit';
import { PaystackService } from '../services/paystack';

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

    // Validate & handle Paystack Secret Key (only update when a real new key is submitted)
    if (req.body.paystackSecretKey !== undefined) {
      const sec = String(req.body.paystackSecretKey).trim();
      if (sec && !sec.includes('••••')) {
        if (!sec.startsWith('sk_test_') && !sec.startsWith('sk_live_')) {
          res.status(400).json({
            success: false,
            message: 'Invalid Paystack Secret Key. It must start with sk_test_ or sk_live_.',
          });
          return;
        }
        payload.paystackSecretKey = sec;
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
