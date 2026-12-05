import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { Admin } from '../models/Admin';
import { StoreSettings } from '../models/StoreSettings';

/**
 * Safe bootstrap seed script.
 * Ensures the authorized Super Admin and default StoreSettings exist
 * without inserting any mock categories, mock products, mock customers, or mock orders.
 */
const seedDatabase = async () => {
  try {
    await connectDB();
    console.log('[Seed] Verifying ShopEasy core configuration...');

    // 1. Authorized Super Admin
    const existingAdmin = await Admin.findOne({ email: 'nuddywale@gmail.com' });
    if (!existingAdmin) {
      const superAdmin = await Admin.create({
        name: 'Nurudeen Adewale',
        email: 'nuddywale@gmail.com',
        password: 'Adewale009',
        role: 'Super Admin',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
        isActive: true,
      });
      console.log(`[Seed] Super Admin provisioned: ${superAdmin.email}`);
    } else {
      console.log(`[Seed] Super Admin already exists: ${existingAdmin.email}`);
    }

    // 2. Store Settings (only create if none exist)
    const existingSettings = await StoreSettings.findOne();
    if (!existingSettings) {
      await StoreSettings.create({
        storeName: 'ShopEasy',
        tagline: 'Shop Smart. Live Better.',
        supportEmail: 'support@shopeasy.com',
        supportPhone: '+234 800 SHOPEASY',
        currency: 'NGN',
        currencySymbol: '₦',
        standardShippingFeeKobo: 200000,
        freeShippingThresholdKobo: 5000000,
        taxPercentage: 7.5,
      });
      console.log('[Seed] Default store settings initialized.');
    } else {
      console.log('[Seed] Store settings preserved.');
    }

    console.log('[Seed] Complete. No mock data was inserted.');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[Seed] Failed:', error);
    process.exit(1);
  }
};

seedDatabase();
