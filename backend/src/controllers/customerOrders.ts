import { Response } from 'express';
import { Order } from '../models/Order';
import { Product } from '../models/Product';
import { Cart } from '../models/Cart';
import { Promotion } from '../models/Promotion';
import { Notification } from '../models/Notification';

export const customerCreateOrder = async (req: any, res: Response): Promise<void> => {
  try {
    const customer = req.customer;
    const {
      items,
      shippingAddress,
      paymentMethod = 'Paystack',
      deliveryMethod = 'standard',
      promoCode,
    } = req.body;

    // Security: NEVER trust prices, subtotals, discounts, shipping fees, or totals from req.body.
    // All monetary calculations are performed strictly on the server from MongoDB records.

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      res.status(400).json({ success: false, message: 'Cannot create order with an empty or invalid item list' });
      return;
    }

    const street = shippingAddress?.street || shippingAddress?.addressLine1;
    if (!shippingAddress || !street || !shippingAddress.city) {
      res.status(400).json({ success: false, message: 'Valid delivery address is required' });
      return;
    }

    const allowedPaymentMethods = ['Paystack', 'Direct Bank Transfer', 'Cash on Delivery'];
    const safePaymentMethod = allowedPaymentMethods.includes(paymentMethod)
      ? paymentMethod
      : 'Paystack';

    let subtotalKobo = 0;
    const orderItems: any[] = [];
    const decrementedItems: Array<{ productId: any; quantity: number }> = [];

    try {
      for (const item of items) {
        const qty = Number(item.quantity);
        if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
          throw new Error('Item quantity must be a whole number between 1 and 99.');
        }

        const productId = item.productId || item.product;
        // Atomic stock reservation prevents overselling under concurrent checkouts
        const product = await Product.findOneAndUpdate(
          { _id: productId, isActive: true, stock: { $gte: qty } },
          { $inc: { stock: -qty, salesCount: qty } },
          { new: true }
        );

        if (!product) {
          const checkProd = await Product.findById(productId);
          if (!checkProd || !checkProd.isActive) {
            throw new Error(`Product ${item.name || ''} is no longer available`);
          }
          throw new Error(`Only ${checkProd.stock} items of ${checkProd.name} left in stock`);
        }

        decrementedItems.push({ productId: product._id, quantity: qty });

        const unitPriceKobo = product.discountedPriceKobo || product.regularPriceKobo;
        if (!Number.isFinite(unitPriceKobo) || unitPriceKobo <= 0) {
          throw new Error(`Invalid server price configuration for ${product.name}`);
        }

        const itemSubtotal = unitPriceKobo * qty;
        subtotalKobo += itemSubtotal;

        orderItems.push({
          productId: product._id,
          product: product._id,
          name: product.name,
          sku: product.sku,
          image: product.images[0] || '',
          unitPriceKobo,
          priceKobo: unitPriceKobo,
          quantity: qty,
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
          subtotalKobo: itemSubtotal,
        });
      }
    } catch (itemErr: any) {
      // Roll back any stock decrements if a later item failed validation
      for (const dec of decrementedItems) {
        await Product.findByIdAndUpdate(dec.productId, {
          $inc: { stock: dec.quantity, salesCount: -dec.quantity },
        });
      }
      res.status(400).json({ success: false, message: itemErr.message });
      return;
    }

    // Server-side shipping fee calculation
    const shippingFeeKobo =
      deliveryMethod === 'express'
        ? 500000 // ₦5,000 express
        : subtotalKobo >= 8000000
        ? 0
        : 250000; // ₦2,500 standard (free >= ₦80,000)

    const taxKobo = 0;

    // Server-side promo code validation & discount calculation (NEVER trust client discountKobo)
    let discountKobo = 0;
    if (promoCode && typeof promoCode === 'string' && promoCode.trim()) {
      const normalizedCode = promoCode.trim().toUpperCase();
      const promo = await Promotion.findOne({ code: normalizedCode, isActive: true });
      const now = new Date();

      const isExpired = promo?.expiresAt && new Date(promo.expiresAt) < now;
      const limitReached =
        promo?.usageLimit !== undefined &&
        promo.usageLimit > 0 &&
        promo.usageCount >= promo.usageLimit;
      const meetsMinOrder = !promo?.minOrderValueKobo || subtotalKobo >= promo.minOrderValueKobo;

      if (promo && !isExpired && !limitReached && meetsMinOrder) {
        if (promo.discountPercentage) {
          discountKobo = Math.round((subtotalKobo * promo.discountPercentage) / 100);
        } else if (promo.fixedDiscountKobo) {
          discountKobo = promo.fixedDiscountKobo;
        }
        if (promo.maxDiscountKobo && discountKobo > promo.maxDiscountKobo) {
          discountKobo = promo.maxDiscountKobo;
        }
        if (discountKobo > subtotalKobo) {
          discountKobo = subtotalKobo;
        }
        await Promotion.findByIdAndUpdate(promo._id, { $inc: { usageCount: 1 } });
      }
    }

    const totalKobo = Math.max(100, subtotalKobo + shippingFeeKobo + taxKobo - discountKobo);

    // Generate unique order number
    const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `SE${dateStr}${randomSuffix}`;
    const addressStr =
      typeof shippingAddress === 'string'
        ? shippingAddress
        : `${shippingAddress.street || shippingAddress.addressLine1 || ''}, ${shippingAddress.city || ''}, ${shippingAddress.state || ''}`;

    const order = await Order.create({
      orderId: orderNumber,
      orderNumber,
      customer: customer._id,
      customerId: customer._id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone || '',
      items: orderItems,
      subtotalKobo,
      deliveryFeeKobo: shippingFeeKobo,
      shippingFeeKobo,
      taxKobo,
      discountKobo,
      totalKobo,
      deliveryAddress: addressStr,
      shippingAddress,
      paymentMethod: safePaymentMethod,
      paymentStatus: 'Pending',
      orderStatus: 'Pending',
      statusHistory: [
        {
          status: 'Pending',
          timestamp: new Date(),
          note: 'Order placed by customer (awaiting payment verification)',
          changedBy: 'Customer',
        },
      ],
      timeline: [
        {
          status: 'Pending',
          timestamp: new Date(),
          note: 'Order placed by customer (awaiting payment verification)',
          updatedBy: 'Customer',
        },
      ],
    });

    // Update customer order counter (totalSpentKobo is only credited once payment is verified for Paystack)
    customer.totalOrders += 1;
    if (safePaymentMethod !== 'Paystack') {
      customer.totalSpentKobo += totalKobo;
    }
    await customer.save();

    // Clear cart if ordered from cart (only immediately for non-Paystack; Paystack clears on verified payment)
    if (safePaymentMethod !== 'Paystack') {
      await Cart.findOneAndUpdate(
        { customer: customer._id },
        { items: [], subtotalKobo: 0, totalKobo: 0 }
      );
    }

    // Send customer notification
    await Notification.create({
      recipientType: 'customer',
      customer: customer._id,
      title: 'Order Created',
      message: `Your order #${order.orderNumber} for ₦${(totalKobo / 100).toLocaleString()} has been created.`,
      type: 'order',
      data: { orderId: order._id.toString() },
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: { order },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerGetOrders = async (req: any, res: Response): Promise<void> => {
  try {
    const customerId = req.customer?._id;
    const { status } = req.query;

    const query: any = {
      $or: [{ customer: customerId }, { customerId: customerId }],
    };
    if (status && status !== 'All' && status !== 'all') {
      query.orderStatus = status;
    }

    const orders = await Order.find(query).sort({ createdAt: -1 });

    res.json({
      success: true,
      data: { orders },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerGetOrderById = async (req: any, res: Response): Promise<void> => {
  try {
    const customerId = req.customer?._id;
    const order = await Order.findOne({
      _id: req.params.id,
      $or: [{ customer: customerId }, { customerId: customerId }],
    });

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found' });
      return;
    }

    res.json({
      success: true,
      data: { order },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerCancelOrder = async (req: any, res: Response): Promise<void> => {
  try {
    const customerId = req.customer?._id;
    const { reason = 'Cancelled by customer' } = req.body;

    const order = await Order.findOne({
      _id: req.params.id,
      $or: [{ customer: customerId }, { customerId: customerId }],
    });
    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found' });
      return;
    }

    if (order.orderStatus !== 'Pending' || order.paymentStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message:
          order.paymentStatus === 'Paid'
            ? 'Paid orders cannot be self-cancelled. Please request a refund from support.'
            : `Order cannot be cancelled because it is already ${order.orderStatus.toLowerCase()}`,
      });
      return;
    }

    order.orderStatus = 'Cancelled';
    order.cancelledAt = new Date();
    order.cancelReason = reason;
    order.timeline.push({
      status: 'Cancelled',
      timestamp: new Date(),
      note: reason,
      updatedBy: 'Customer',
    });

    await order.save();

    // Restock items
    for (const item of order.items) {
      const pId = item.productId || item.product;
      if (pId) {
        await Product.findByIdAndUpdate(pId, {
          $inc: { stock: item.quantity, salesCount: -item.quantity },
        });
      }
    }

    res.json({
      success: true,
      message: 'Order cancelled successfully',
      data: { order },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
