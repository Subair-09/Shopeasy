import React, { useState, useEffect } from 'react';
import {
  ShoppingCart,
  CheckCircle2,
  Clock,
  Truck,
  Search,
  RefreshCw,
  Eye,
  X,
  ArrowUpRight,
  Package,
} from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { apiClient } from '../services/api';

const formatOrderDateParts = (dateStr?: string) => {
  if (!dateStr) return { date: '—', time: '' };
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  return {
    date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  };
};

export const Orders: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'All' | 'Pending' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled'>('All');
  const [orders, setOrders] = useState<any[]>([]);
  const [counts, setCounts] = useState<{
    all: number;
    pending: number;
    processing: number;
    shipped: number;
    delivered: number;
    cancelled: number;
  }>({
    all: 0,
    pending: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [refunding, setRefunding] = useState(false);

  useEffect(() => {
    fetchOrders();
  }, [activeTab]);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/orders', {
        params: { status: activeTab, search, limit: 100 },
      });
      if (res.data?.success && res.data?.data) {
        setOrders(res.data.data.orders || []);
        if (res.data.data.counts) {
          setCounts(res.data.data.counts);
        }
      } else {
        setOrders([]);
      }
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetails = (order: any) => {
    setSelectedOrder(order);
    setModalOpen(true);
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!selectedOrder) return;
    try {
      await apiClient.patch(`/orders/${selectedOrder._id}/status`, {
        status: newStatus,
        note: `Status updated to ${newStatus} by admin`,
      });
      await fetchOrders();
      setSelectedOrder({ ...selectedOrder, orderStatus: newStatus });
    } catch (e: any) {
      alert(e.response?.data?.message || 'Failed to update order status');
    }
  };

  const handleRefundOrder = async () => {
    if (!selectedOrder?.paymentReference) return;
    const reason = prompt('Enter reason for refunding this Paystack payment:', 'Customer requested refund');
    if (!reason) return;

    setRefunding(true);
    try {
      const res = await apiClient.post(
        `/payments/${encodeURIComponent(selectedOrder.paymentReference)}/refund`,
        { reason }
      );
      alert(res.data?.message || 'Refund processed successfully via Paystack.');
      await fetchOrders();
      setSelectedOrder({
        ...selectedOrder,
        paymentStatus: 'Refunded',
        orderStatus: 'Refunded',
      });
    } catch (e: any) {
      alert(e.response?.data?.message || 'Refund failed.');
    } finally {
      setRefunding(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Delivered':
        return 'bg-[#E7F8F0] text-[#19A76B]';
      case 'Processing':
        return 'bg-[#FFF8E7] text-[#FFBE45]';
      case 'Shipped':
        return 'bg-[#EBF3FF] text-[#3B82F6]';
      case 'Pending':
        return 'bg-[#EEEAFE] text-[#5135ED]';
      case 'Cancelled':
        return 'bg-[#FEECEE] text-[#E94B59]';
      default:
        return 'bg-gray-100 text-gray-700';
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (activeTab !== 'All' && o.orderStatus !== activeTab) return false;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      const matchesId = (o.orderNumber || '').toLowerCase().includes(q);
      const matchesName = (o.customer?.name || o.customerName || o.shippingAddress?.fullName || '').toLowerCase().includes(q);
      const matchesEmail = (o.customer?.email || o.customerEmail || '').toLowerCase().includes(q);
      if (!matchesId && !matchesName && !matchesEmail) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* ===================== PAGE HEADER ===================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#15152D] tracking-tight">Orders</h1>
          <p className="text-xs text-[#77778D] font-medium mt-0.5">
            Real customer orders stored in the ShopEasy database.
          </p>
        </div>
        <button
          onClick={fetchOrders}
          className="flex items-center space-x-2 bg-white hover:bg-[#F7F7FC] px-3.5 py-2 rounded-xl border border-[#E8E7F0] shadow-xs text-xs font-bold text-[#15152D] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#5135ED] ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Orders</span>
        </button>
      </div>

      {/* ===================== 4 METRICS CARDS (LIVE DATABASE DATA) ===================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#5135ED]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Total Orders</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : (counts.all ?? orders.length).toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#5135ED] flex items-center mt-0.5">
                <span>In database</span>
              </p>
            </div>
          </div>
          <Sparkline color="purple" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#10B981]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#E7F8F0] text-[#10B981] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Delivered Orders</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : (counts.delivered ?? 0).toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#19A76B] flex items-center mt-0.5">
                <ArrowUpRight className="w-3 h-3 mr-0.5" />
                <span>
                  {counts.all > 0 ? Math.round((counts.delivered / counts.all) * 100) : 0}% delivered
                </span>
              </p>
            </div>
          </div>
          <Sparkline color="green" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#F59E0B]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF8E7] text-[#F59E0B] flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Processing Orders</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : (counts.processing ?? 0).toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#F59E0B] flex items-center mt-0.5">
                <span>In progress</span>
              </p>
            </div>
          </div>
          <Sparkline color="orange" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#3B82F6]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EBF3FF] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Pending Orders</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : (counts.pending ?? 0).toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#3B82F6] flex items-center mt-0.5">
                <span>Awaiting fulfillment</span>
              </p>
            </div>
          </div>
          <Sparkline color="blue" />
        </div>
      </div>

      {/* ===================== FILTER TABS & SEARCH BAR ===================== */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Status Tabs */}
        <div className="flex items-center space-x-2 overflow-x-auto pb-1 lg:pb-0">
          {[
            { label: 'All', count: counts.all },
            { label: 'Pending', count: counts.pending },
            { label: 'Processing', count: counts.processing },
            { label: 'Shipped', count: counts.shipped },
            { label: 'Delivered', count: counts.delivered },
            { label: 'Cancelled', count: counts.cancelled },
          ].map((tab) => {
            const isActive = activeTab === tab.label;
            return (
              <button
                key={tab.label}
                onClick={() => setActiveTab(tab.label as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-[#5135ED] text-white shadow-sm'
                    : 'bg-white text-[#77778D] hover:text-[#15152D] border border-[#E8E7F0]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {/* Search by order ID or customer */}
        <div className="flex items-center space-x-2">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#77778D] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by order ID or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white text-[#15152D] text-xs rounded-xl pl-10 pr-4 py-2 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
            />
          </div>
        </div>
      </div>

      {/* ===================== ORDERS TABLE ===================== */}
      <div className="bg-white rounded-2xl border border-[#E8E7F0] shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F7FC] text-[#77778D] font-bold border-b border-[#E8E7F0]">
              <tr>
                <th className="p-4">Order ID</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Products</th>
                <th className="p-4">Total Amount</th>
                <th className="p-4">Order Date</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E7F0]">
              {!loading && filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center mx-auto mb-3">
                      <ShoppingCart className="w-6 h-6" />
                    </div>
                    <h4 className="font-extrabold text-sm text-[#15152D]">No orders found</h4>
                    <p className="text-xs text-[#77778D] mt-1 max-w-sm mx-auto">
                      {search || activeTab !== 'All'
                        ? 'No orders matched your current filter or search query.'
                        : 'No customer orders have been placed yet. Real orders from the ShopEasy mobile app will appear here.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const totalNaira =
                    order.totalAmount ?? Math.round((order.totalKobo || 0) / 100);
                  const totalFormatted = `₦${totalNaira.toLocaleString()}`;
                  const customerName =
                    order.customer?.name ||
                    order.customerName ||
                    order.shippingAddress?.fullName ||
                    'Customer';
                  const customerEmail =
                    order.customer?.email || order.customerEmail || '—';
                  const customerAvatar = order.customer?.avatar || '';
                  const initials = customerName
                    .split(' ')
                    .map((n: string) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2);
                  const extraItems = Math.max(0, (order.items?.length || 0) - 2);
                  const { date, time } = formatOrderDateParts(order.createdAt);

                  return (
                    <tr key={order._id || order.orderNumber} className="hover:bg-gray-50/60 transition-colors">
                      {/* Order ID & timestamp */}
                      <td className="p-4">
                        <p className="font-extrabold text-[#15152D]">{order.orderNumber}</p>
                        <p className="text-[11px] text-[#77778D]">
                          {date}
                          {time ? ` • ${time}` : ''}
                        </p>
                      </td>

                      {/* Customer */}
                      <td className="p-4">
                        <div className="flex items-center space-x-3">
                          {customerAvatar ? (
                            <img
                              src={customerAvatar}
                              alt={customerName}
                              className="w-9 h-9 rounded-full object-cover border border-[#E8E7F0]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#EEEAFE] text-[#5135ED] font-extrabold text-xs flex items-center justify-center border border-[#E8E7F0]">
                              {initials || 'C'}
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-[#15152D]">{customerName}</p>
                            <p className="text-[11px] text-[#77778D]">{customerEmail}</p>
                          </div>
                        </div>
                      </td>

                      {/* Product Thumbnails */}
                      <td className="p-4">
                        <div className="flex items-center space-x-1.5">
                          {order.items?.slice(0, 2).map((item: any, i: number) =>
                            item.image ? (
                              <img
                                key={i}
                                src={item.image}
                                alt={item.name || 'Item'}
                                className="w-9 h-9 rounded-lg object-contain bg-[#F7F7FC] p-1 border border-[#E8E7F0]"
                              />
                            ) : (
                              <div
                                key={i}
                                className="w-9 h-9 rounded-lg bg-[#F7F7FC] text-[#77778D] flex items-center justify-center border border-[#E8E7F0]"
                              >
                                <Package className="w-4 h-4" />
                              </div>
                            )
                          )}
                          {extraItems > 0 && (
                            <span className="text-[10px] font-bold text-[#77778D] bg-[#F7F7FC] border border-[#E8E7F0] px-1.5 py-1 rounded-md">
                              +{extraItems} more
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Total Amount */}
                      <td className="p-4 font-extrabold text-[#15152D]">
                        {totalFormatted}
                      </td>

                      {/* Order Date */}
                      <td className="p-4 text-[#15152D] font-medium">
                        <p>{date}</p>
                        {time && <p className="text-[11px] text-[#77778D]">{time}</p>}
                      </td>

                      {/* Status Pill */}
                      <td className="p-4">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold ${getStatusBadge(order.orderStatus)}`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5" />
                          {order.orderStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => handleOpenDetails(order)}
                            className="border border-[#E8E7F0] hover:border-[#5135ED] text-[#5135ED] font-bold px-3 py-1.5 rounded-lg flex items-center space-x-1 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Count Footer */}
        <div className="p-4 border-t border-[#E8E7F0] flex items-center justify-between text-xs text-[#77778D] font-semibold">
          <p>
            Showing <strong className="text-[#15152D] font-bold">{filteredOrders.length}</strong> of{' '}
            <strong className="text-[#15152D] font-bold">{counts.all}</strong> order(s)
          </p>
          <div className="flex items-center space-x-1">
            <span className="text-[11px] text-[#77778D]">Database synchronized</span>
          </div>
        </div>
      </div>

      {/* ===================== ORDER DETAILS MODAL ===================== */}
      {modalOpen && selectedOrder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-[#E8E7F0] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#E8E7F0] mb-4">
              <div>
                <h3 className="font-extrabold text-base text-[#15152D]">
                  Order Details: {selectedOrder.orderNumber}
                </h3>
                <p className="text-xs text-[#77778D] mt-0.5">
                  {(() => {
                    const { date, time } = formatOrderDateParts(selectedOrder.createdAt);
                    return time ? `${date} • ${time}` : date;
                  })()}
                </p>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-[#77778D] hover:text-[#15152D]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Status Transition Control */}
            <div className="bg-[#F7F7FC] p-3.5 rounded-2xl mb-4 border border-[#E8E7F0]">
              <label className="block text-xs font-bold text-[#15152D] mb-2">Update Order Status</label>
              <div className="flex flex-wrap gap-2">
                {['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map((st) => (
                  <button
                    key={st}
                    onClick={() => handleStatusChange(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      selectedOrder.orderStatus === st
                        ? 'bg-[#5135ED] text-white shadow-sm'
                        : 'bg-white text-[#77778D] border border-[#E8E7F0] hover:text-[#15152D]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Customer & Shipping info */}
            <div className="space-y-3 text-xs mb-5">
              <div className="p-3 bg-white rounded-xl border border-[#E8E7F0]">
                <p className="font-bold text-[#15152D] mb-1">Customer Information</p>
                <p className="text-[#77778D]">
                  <span className="font-semibold text-[#15152D]">Name:</span>{' '}
                  {selectedOrder.customer?.name || selectedOrder.customerName || selectedOrder.shippingAddress?.fullName || '—'}
                </p>
                <p className="text-[#77778D]">
                  <span className="font-semibold text-[#15152D]">Email:</span>{' '}
                  {selectedOrder.customer?.email || selectedOrder.customerEmail || '—'}
                </p>
                <p className="text-[#77778D]">
                  <span className="font-semibold text-[#15152D]">Payment:</span>{' '}
                  {selectedOrder.paymentMethod || '—'} ({selectedOrder.paymentStatus || 'Pending'})
                </p>
                {selectedOrder.paymentReference && (
                  <p className="text-[#77778D] mt-0.5">
                    <span className="font-semibold text-[#15152D]">Paystack Ref:</span>{' '}
                    <span className="font-mono text-[#5135ED]">{selectedOrder.paymentReference}</span>
                  </p>
                )}
                {selectedOrder.paymentStatus === 'Paid' &&
                  selectedOrder.paymentReference &&
                  (selectedOrder.paymentMethod || '').toLowerCase().includes('paystack') && (
                    <button
                      type="button"
                      onClick={handleRefundOrder}
                      disabled={refunding}
                      className="mt-2.5 bg-[#FEECEE] hover:bg-[#E94B59] text-[#E94B59] hover:text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {refunding ? 'Processing Refund...' : 'Issue Paystack Refund'}
                    </button>
                  )}
              </div>

              {/* Items List */}
              <div className="p-3 bg-white rounded-xl border border-[#E8E7F0]">
                <p className="font-bold text-[#15152D] mb-2">Ordered Items ({selectedOrder.items?.length || 0})</p>
                <div className="space-y-2">
                  {(selectedOrder.items || []).map((item: any, idx: number) => {
                    const unitNaira = item.priceKobo
                      ? item.priceKobo / 100
                      : item.unitPriceKobo
                      ? item.unitPriceKobo / 100
                      : 0;
                    return (
                      <div key={idx} className="flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-10 h-10 rounded-lg object-contain bg-[#F7F7FC] p-1 border border-[#E8E7F0]"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-[#F7F7FC] text-[#77778D] flex items-center justify-center border border-[#E8E7F0]">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-[#15152D]">{item.name}</p>
                            <p className="text-[11px] text-[#77778D]">Qty: {item.quantity || 1}</p>
                          </div>
                        </div>
                        <p className="font-bold text-[#5135ED]">
                          ₦{Math.round(unitNaira * (item.quantity || 1)).toLocaleString()}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Total Summary */}
              <div className="p-3.5 bg-[#EEEAFE] rounded-xl flex items-center justify-between font-extrabold text-[#5135ED]">
                <span>Total Amount</span>
                <span className="text-base">
                  ₦{(selectedOrder.totalAmount ?? Math.round((selectedOrder.totalKobo || 0) / 100)).toLocaleString()}
                </span>
              </div>
            </div>

            <button
              onClick={() => setModalOpen(false)}
              className="w-full bg-[#5135ED] text-white font-bold py-2.5 rounded-xl hover:bg-[#3925C5]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
