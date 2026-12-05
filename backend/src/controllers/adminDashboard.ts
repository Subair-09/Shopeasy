import { Request, Response } from 'express';
import { Order } from '../models/Order';
import { Customer } from '../models/Customer';
import { Product } from '../models/Product';
import { koboToNaira } from '../utils/currency';

const formatGrowth = (current: number, previous: number): string => {
  if (current === 0 && previous === 0) return '0%';
  if (previous === 0) return '+100%';
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return `${rounded >= 0 ? '+' : ''}${rounded}%`;
};

export const adminGetDashboardData = async (req: Request, res: Response): Promise<void> => {
  try {
    const { range = '30D' } = req.query;

    let days = 30;
    if (range === '7D') days = 7;
    if (range === '90D') days = 90;
    if (range === '1Y') days = 365;

    const now = new Date();
    const periodStart = new Date(now.getTime() - days * 86400000);
    const prevPeriodStart = new Date(now.getTime() - days * 2 * 86400000);

    // 1. Metric Counts & Totals (100% live database records)
    const [
      ordersCount,
      customersCount,
      productsCount,
      paidOrders,
      currentPeriodOrders,
      prevPeriodOrders,
      currentCustomers,
      prevCustomers,
      currentProducts,
      prevProducts,
      returningCustomersCount,
    ] = await Promise.all([
      Order.countDocuments(),
      Customer.countDocuments(),
      Product.countDocuments(),
      Order.find({ paymentStatus: 'Paid' }).select('totalKobo createdAt'),
      Order.find({ createdAt: { $gte: periodStart } }).select('totalKobo paymentStatus orderStatus createdAt'),
      Order.find({ createdAt: { $gte: prevPeriodStart, $lt: periodStart } }).select('totalKobo paymentStatus orderStatus'),
      Customer.countDocuments({ createdAt: { $gte: periodStart } }),
      Customer.countDocuments({ createdAt: { $gte: prevPeriodStart, $lt: periodStart } }),
      Product.countDocuments({ createdAt: { $gte: periodStart } }),
      Product.countDocuments({ createdAt: { $gte: prevPeriodStart, $lt: periodStart } }),
      Customer.countDocuments({ totalOrders: { $gt: 1 } }),
    ]);

    const totalSalesKobo = paidOrders.reduce((acc, curr) => acc + (curr.totalKobo || 0), 0);
    const totalSalesNaira = koboToNaira(totalSalesKobo);

    const currentSalesKobo = currentPeriodOrders
      .filter((o) => o.paymentStatus === 'Paid')
      .reduce((acc, o) => acc + (o.totalKobo || 0), 0);
    const prevSalesKobo = prevPeriodOrders
      .filter((o) => o.paymentStatus === 'Paid')
      .reduce((acc, o) => acc + (o.totalKobo || 0), 0);

    // 2. Sales Overview Chart Points computed from real orders in MongoDB
    const salesChartData: { date: string; sales: number; orders: number }[] = [];

    if (range === '1Y') {
      // Group into last 12 calendar months
      const bucketMap = new Map<string, { label: string; sales: number; orders: number }>();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        bucketMap.set(key, { label, sales: 0, orders: 0 });
      }

      for (const order of currentPeriodOrders) {
        if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') continue;
        const dt = new Date((order as any).createdAt);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const bucket = bucketMap.get(key);
        if (bucket) {
          bucket.orders += 1;
          if (order.paymentStatus === 'Paid') {
            bucket.sales += koboToNaira(order.totalKobo || 0);
          }
        }
      }

      for (const b of bucketMap.values()) {
        salesChartData.push({ date: b.label, sales: b.sales, orders: b.orders });
      }
    } else if (range === '90D') {
      // Group into 13 weekly buckets
      const buckets: { start: number; end: number; label: string; sales: number; orders: number }[] = [];
      for (let i = 12; i >= 0; i--) {
        const end = now.getTime() - i * 7 * 86400000;
        const start = end - 7 * 86400000;
        const label = new Date(end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        buckets.push({ start, end, label, sales: 0, orders: 0 });
      }

      for (const order of currentPeriodOrders) {
        if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') continue;
        const ts = new Date((order as any).createdAt).getTime();
        const bucket = buckets.find((b) => ts >= b.start && ts <= b.end);
        if (bucket) {
          bucket.orders += 1;
          if (order.paymentStatus === 'Paid') {
            bucket.sales += koboToNaira(order.totalKobo || 0);
          }
        }
      }

      for (const b of buckets) {
        salesChartData.push({ date: b.label, sales: b.sales, orders: b.orders });
      }
    } else {
      // 7D or 30D: exact daily buckets
      const bucketMap = new Map<string, { label: string; sales: number; orders: number }>();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        bucketMap.set(key, { label, sales: 0, orders: 0 });
      }

      for (const order of currentPeriodOrders) {
        if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') continue;
        const dt = new Date((order as any).createdAt);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        const bucket = bucketMap.get(key);
        if (bucket) {
          bucket.orders += 1;
          if (order.paymentStatus === 'Paid') {
            bucket.sales += koboToNaira(order.totalKobo || 0);
          }
        }
      }

      for (const b of bucketMap.values()) {
        salesChartData.push({ date: b.label, sales: b.sales, orders: b.orders });
      }
    }

    // 3. Recent Orders (5 latest real orders)
    const recentOrders = await Order.find()
      .populate('customer', 'name email avatar')
      .populate('items.product', 'name images')
      .sort({ createdAt: -1 })
      .limit(5);

    // 4. Top Selling Products (top 5 active products from DB)
    const topSellingProducts = await Product.find({ isActive: true })
      .sort({ salesCount: -1, createdAt: -1 })
      .limit(5);

    // 5. Real Customer Growth Breakdown
    let newCustomersPercentage = 0;
    let returningCustomersPercentage = 0;
    if (customersCount > 0) {
      returningCustomersPercentage = Math.round((returningCustomersCount / customersCount) * 100);
      newCustomersPercentage = Math.max(0, 100 - returningCustomersPercentage);
    }

    res.json({
      success: true,
      data: {
        metrics: {
          totalSalesNaira,
          totalSalesFormatted: `₦${totalSalesNaira.toLocaleString()}`,
          salesGrowth: formatGrowth(currentSalesKobo, prevSalesKobo),
          totalOrders: ordersCount,
          ordersGrowth: formatGrowth(currentPeriodOrders.length, prevPeriodOrders.length),
          totalCustomers: customersCount,
          customersGrowth: formatGrowth(currentCustomers, prevCustomers),
          totalProducts: productsCount,
          productsGrowth: formatGrowth(currentProducts, prevProducts),
        },
        salesOverview: {
          activeRange: range,
          chartData: salesChartData,
        },
        recentOrders,
        topSellingProducts,
        customerGrowth: {
          totalCustomersFormatted:
            customersCount >= 1000 ? `${(customersCount / 1000).toFixed(1)}K` : `${customersCount}`,
          newCustomersPercentage,
          returningCustomersPercentage,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
