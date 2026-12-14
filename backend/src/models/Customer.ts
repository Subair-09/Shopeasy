import { Schema, model, Document } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface ICustomerAddress {
  _id?: string;
  title: string;
  street: string;
  city: string;
  state: string;
  formattedAddress?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  isDefault: boolean;
}

export interface ICustomer extends Document {
  name: string;
  email: string;
  password?: string;
  phone: string;
  avatar?: string;
  isActive: boolean;
  isVerified: boolean;
  otpCode?: string;
  otpExpiresAt?: Date;
  addresses: ICustomerAddress[];
  totalOrders: number;
  totalSpentKobo: number;
  lastLogin?: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    phone: { type: String, default: '' },
    avatar: {
      type: String,
      default: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
    },
    isActive: { type: Boolean, default: true },
    isVerified: { type: Boolean, default: false },
    otpCode: { type: String },
    otpExpiresAt: { type: Date },
    addresses: [
      {
        title: { type: String, default: 'Home' },
        street: { type: String, required: true },
        city: { type: String, required: true },
        state: { type: String, required: true },
        formattedAddress: { type: String, default: '' },
        placeId: { type: String, default: '' },
        latitude: { type: Number },
        longitude: { type: Number },
        isDefault: { type: Boolean, default: false },
      },
    ],
    totalOrders: { type: Number, default: 0 },
    totalSpentKobo: { type: Number, default: 0 },
    lastLogin: { type: Date },
  },
  { timestamps: true }
);

CustomerSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

CustomerSchema.methods.comparePassword = async function (candidate: string): Promise<boolean> {
  if (!this.password || !candidate) return false;
  if (!this.password.startsWith('$2')) {
    const isPlainMatch = candidate === this.password;
    if (isPlainMatch) {
      const salt = await bcrypt.genSalt(10);
      this.password = await bcrypt.hash(candidate, salt);
      await this.save();
      return true;
    }
    return false;
  }
  return bcrypt.compare(candidate, this.password);
};

export const Customer = model<ICustomer>('Customer', CustomerSchema);
