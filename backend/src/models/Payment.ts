import { Schema, model, Document } from 'mongoose';

export type PaymentRecordStatus =
  | 'Pending'
  | 'Success'
  | 'Failed'
  | 'Abandoned'
  | 'Reversed'
  | 'Refunded';

export interface ISanitizedGatewaySummary {
  transactionId?: number | string;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  gatewayResponse?: string;
  paidAt?: string;
  cardBrand?: string;
  cardLast4?: string;
  bank?: string;
}

export interface IPayment extends Document {
  orderId: Schema.Types.ObjectId | string;
  orderNumber: string;
  customerId: Schema.Types.ObjectId | string;
  reference: string;
  amountKobo: number;
  currency: string;
  channel: string;
  environment: 'test' | 'live';
  status: PaymentRecordStatus;
  gatewayResponse?: ISanitizedGatewaySummary;
  paidAt?: Date;
  processedWebhookEvents: string[];
  verificationAttempts: number;
  lastVerificationError?: string;
  refundInProgress: boolean;
  refundedAmountKobo: number;
  refundReference?: string;
  refundReason?: string;
  refundedBy?: string;
  refundedAt?: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    reference: { type: String, required: true, unique: true, index: true },
    amountKobo: { type: Number, required: true, min: 100 },
    currency: { type: String, default: 'NGN', uppercase: true },
    channel: { type: String, default: 'paystack' },
    environment: { type: String, enum: ['test', 'live'], default: 'test' },
    status: {
      type: String,
      enum: ['Pending', 'Success', 'Failed', 'Abandoned', 'Reversed', 'Refunded'],
      default: 'Pending',
      index: true,
    },
    // Strictly sanitized non-PCI summary (never stores PIN, CVV, or full PAN)
    gatewayResponse: { type: Schema.Types.Mixed },
    paidAt: { type: Date },
    processedWebhookEvents: { type: [String], default: [] },
    verificationAttempts: { type: Number, default: 0 },
    lastVerificationError: { type: String, default: '' },
    refundInProgress: { type: Boolean, default: false },
    refundedAmountKobo: { type: Number, default: 0, min: 0 },
    refundReference: { type: String },
    refundReason: { type: String },
    refundedBy: { type: String },
    refundedAt: { type: Date },
  },
  { timestamps: true }
);

// Database-level safeguard: prevent duplicate successful payment records for the same order
PaymentSchema.index(
  { orderId: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'Success' },
    name: 'unique_successful_payment_per_order',
  }
);

export const Payment = model<IPayment>('Payment', PaymentSchema);
