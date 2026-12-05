import { Schema, model, Document } from 'mongoose';

export interface IStoreSettings extends Document {
  storeName: string;
  tagline: string;
  storeLogo: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  supportEmail?: string;
  supportPhone?: string;
  storeAddress: string;
  currency: string;
  currencySymbol: string;
  deliveryFeeKobo: number;
  standardShippingFeeKobo?: number;
  freeDeliveryThresholdKobo: number;
  freeShippingThresholdKobo?: number;
  taxPercentage: number;
  codEnabled: boolean;
  isOpen: boolean;
  paystackEnabled: boolean;
  paystackPublicKey: string;
  paystackSecretKey: string;
}

const StoreSettingsSchema = new Schema<IStoreSettings>(
  {
    storeName: { type: String, default: 'ShopEasy' },
    tagline: { type: String, default: 'Shop Smart. Live Better.' },
    storeLogo: { type: String, default: '' },
    description: { type: String, default: 'Nigeria’s premium e-commerce shopping experience.' },
    contactEmail: { type: String, default: 'support@shopeasy.com' },
    contactPhone: { type: String, default: '+234 800 SHOPEASY' },
    supportEmail: { type: String, default: 'support@shopeasy.com' },
    supportPhone: { type: String, default: '+234 800 SHOPEASY' },
    storeAddress: { type: String, default: 'Lagos, Nigeria' },
    currency: { type: String, default: 'NGN' },
    currencySymbol: { type: String, default: '₦' },
    deliveryFeeKobo: { type: Number, default: 250000 }, // ₦2,500
    standardShippingFeeKobo: { type: Number, default: 250000 },
    freeDeliveryThresholdKobo: { type: Number, default: 8000000 }, // ₦80,000
    freeShippingThresholdKobo: { type: Number, default: 8000000 },
    taxPercentage: { type: Number, default: 0 },
    codEnabled: { type: Boolean, default: true },
    isOpen: { type: Boolean, default: true },
    paystackEnabled: { type: Boolean, default: true },
    paystackPublicKey: { type: String, default: '' },
    paystackSecretKey: { type: String, default: '' },
  },
  { timestamps: true }
);

export const StoreSettings = model<IStoreSettings>('StoreSettings', StoreSettingsSchema);
