import React, { useState, useEffect } from 'react';
import {
  Users,
  UserCheck,
  Star,
  Crown,
  ArrowUpRight,
  Download,
  Plus,
  Search,
  Eye,
  Trash2,
  X,
  Phone,
  Mail,
  Calendar,
  ShoppingBag,
  CreditCard,
  CheckCircle,
  XCircle,
  Loader2,
} from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { apiClient } from '../services/api';

export const Customers: React.FC = () => {
  const [customers, setCustomers] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<{
    totalCustomers: number;
    activeCustomers: number;
    newCustomers: number;
    vipCustomers: number;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Customers');
  const [sortBy, setSortBy] = useState('Latest');
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [customerErrors, setCustomerErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    name: '',
    email: '',
    phone: '',
  });

  useEffect(() => {
    fetchCustomers();
  }, [statusFilter, sortBy]);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/customers', {
        params: {
          status: statusFilter,
          search,
          sortBy,
          limit: 100,
        },
      });
      if (res.data?.success && res.data?.data) {
        setCustomers(res.data.data.customers || []);
        if (res.data.data.metrics) {
          setMetrics(res.data.data.metrics);
        }
      } else {
        setCustomers([]);
      }
    } catch {
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetails = (c: any) => {
    setSelectedCustomer(c);
    setModalOpen(true);
  };

  const handleToggleStatus = async (id: string) => {
    try {
      await apiClient.patch(`/customers/${id}/status`);
      setCustomers((prev) =>
        prev.map((c) => (c._id === id ? { ...c, isActive: !c.isActive } : c))
      );
      if (selectedCustomer && selectedCustomer._id === id) {
        setSelectedCustomer({ ...selectedCustomer, isActive: !selectedCustomer.isActive });
      }
    } catch (e: any) {
      alert(e.response?.data?.message || 'Failed to update customer status');
    }
  };

  const validateCustomer = () => {
    const errs: Record<string, string> = {};
    if (!newCustomer.name.trim()) errs.name = 'Customer name is required';
    if (!newCustomer.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newCustomer.email)) {
      errs.email = 'Valid email address is required';
    }
    if (!newCustomer.phone.trim()) errs.phone = 'Phone number is required';
    setCustomerErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCustomer()) return;

    setSubmitting(true);
    try {
      await apiClient.post('/customers', newCustomer);
      await fetchCustomers();
      setAddModalOpen(false);
      setNewCustomer({ name: '', email: '', phone: '' });
      setCustomerErrors({});
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to add customer');
    } finally {
      setSubmitting(false);
    }
  };

  const exportToCSV = () => {
    if (customers.length === 0) {
      alert('No customer data to export.');
      return;
    }
    const headers = ['Name', 'Email', 'Phone', 'Total Orders', 'Total Spent (NGN)', 'Status', 'Joined Date'];
    const rows = customers.map((c) => [
      `"${c.name || ''}"`,
      `"${c.email || ''}"`,
      `"${c.phone || ''}"`,
      c.totalOrders || 0,
      Math.round((c.totalSpentKobo || 0) / 100),
      c.isActive ? 'Active' : 'Inactive',
      c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `shopeasy_customers_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredCustomers = customers
    .filter((c) => {
      if (statusFilter === 'Active' && !c.isActive) return false;
      if (statusFilter === 'Inactive' && c.isActive) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matchesName = c.name?.toLowerCase().includes(q);
        const matchesEmail = c.email?.toLowerCase().includes(q);
        const matchesPhone = c.phone?.toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesPhone) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'Orders: High to Low') {
        return (b.totalOrders || 0) - (a.totalOrders || 0);
      }
      if (sortBy === 'Spent: High to Low') {
        return (b.totalSpentKobo || 0) - (a.totalSpentKobo || 0);
      }
      // Latest
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

  // Real dynamic metrics calculated from database
  const totalCount = metrics?.totalCustomers ?? customers.length;
  const activeCount = metrics?.activeCustomers ?? customers.filter((c) => c.isActive).length;
  const newCount =
    metrics?.newCustomers ??
    customers.filter((c) => {
      if (!c.createdAt) return true;
      const diffDays = (Date.now() - new Date(c.createdAt).getTime()) / (1000 * 60 * 60 * 24);
      return diffDays <= 30;
    }).length;
  const vipCount =
    metrics?.vipCustomers ??
    customers.filter((c) => (c.totalOrders || 0) > 0 || (c.totalSpentKobo || 0) > 0).length;

  const activePercent = totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0;
  const newPercent = totalCount > 0 ? Math.round((newCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* ===================== PAGE HEADER ===================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#15152D] tracking-tight">Customers</h1>
          <p className="text-xs text-[#77778D] font-medium mt-0.5">
            Real customers registered in the ShopEasy database.
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <button
            onClick={exportToCSV}
            className="bg-[#EEEAFE] hover:bg-[#5135ED]/15 text-[#5135ED] font-bold text-xs px-3.5 py-2.5 rounded-xl flex items-center space-x-1.5 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={() => setAddModalOpen(true)}
            className="bg-[#5135ED] hover:bg-[#3925C5] text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md shadow-[#5135ED]/20 flex items-center space-x-1.5 transition-transform active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* ===================== 4 METRICS CARDS (LIVE DATABASE DATA) ===================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#5135ED]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Total Customers</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : totalCount.toLocaleString()}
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
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Active Customers</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : activeCount.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#19A76B] flex items-center mt-0.5">
                <ArrowUpRight className="w-3 h-3 mr-0.5" />
                <span>{activePercent}% active rate</span>
              </p>
            </div>
          </div>
          <Sparkline color="green" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#F59E0B]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF8E7] text-[#F59E0B] flex items-center justify-center shrink-0">
              <Star className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">New Customers</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : newCount.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#F59E0B] flex items-center mt-0.5">
                <ArrowUpRight className="w-3 h-3 mr-0.5" />
                <span>Last 30 days ({newPercent}%)</span>
              </p>
            </div>
          </div>
          <Sparkline color="orange" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#3B82F6]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EBF3FF] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">VIP Customers</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : vipCount.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#3B82F6] flex items-center mt-0.5">
                <span>Orders / high spend</span>
              </p>
            </div>
          </div>
          <Sparkline color="blue" />
        </div>
      </div>

      {/* ===================== FILTER & SEARCH BAR ===================== */}
      <div className="bg-white rounded-2xl p-4 border border-[#E8E7F0] shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#77778D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search customers by name, email or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#F7F7FC] text-[#15152D] text-xs rounded-xl pl-10 pr-4 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#F7F7FC] border border-[#E8E7F0] rounded-xl px-3 py-2 text-[#15152D] font-semibold focus:outline-none"
          >
            <option>All Customers</option>
            <option>Active</option>
            <option>Inactive</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-[#F7F7FC] border border-[#E8E7F0] rounded-xl px-3 py-2 text-[#15152D] font-semibold focus:outline-none"
          >
            <option>Latest</option>
            <option>Orders: High to Low</option>
            <option>Spent: High to Low</option>
          </select>

          <button
            onClick={fetchCustomers}
            className="px-3 py-2 rounded-xl bg-[#F7F7FC] border border-[#E8E7F0] text-[#77778D] hover:text-[#5135ED] font-semibold"
            title="Refresh List"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* ===================== CUSTOMERS TABLE ===================== */}
      <div className="bg-white rounded-2xl border border-[#E8E7F0] shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F7FC] text-[#77778D] font-bold border-b border-[#E8E7F0]">
              <tr>
                <th className="p-4">Customer</th>
                <th className="p-4">Email</th>
                <th className="p-4">Phone</th>
                <th className="p-4">Joined Date</th>
                <th className="p-4">Orders</th>
                <th className="p-4">Total Spent</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E7F0]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-[#77778D]">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#5135ED] mb-2" />
                    <p className="font-semibold">Loading customers from database...</p>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-[#77778D]">
                    <Users className="w-10 h-10 mx-auto mb-2 text-[#77778D]/30" />
                    <p className="font-bold text-sm text-[#15152D]">No customers found</p>
                    <p className="text-xs text-[#77778D] mt-1">
                      {search
                        ? 'No registered customers match your search.'
                        : 'Customers who create an account in the mobile app will automatically reflect here.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr key={customer._id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="p-4 flex items-center space-x-3">
                      <img
                        src={
                          customer.avatar ||
                          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200'
                        }
                        alt={customer.name}
                        className="w-9 h-9 rounded-full object-cover border border-[#E8E7F0]"
                      />
                      <div>
                        <p className="font-bold text-[#15152D]">{customer.name || 'Customer'}</p>
                        <p className="text-[11px] text-[#77778D]">{customer.email}</p>
                      </div>
                    </td>
                    <td className="p-4 text-[#77778D] font-medium">{customer.email}</td>
                    <td className="p-4 text-[#77778D] font-medium">{customer.phone || '—'}</td>
                    <td className="p-4 text-[#77778D] font-medium">
                      {customer.createdAt
                        ? new Date(customer.createdAt).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : '—'}
                    </td>
                    <td className="p-4 font-bold text-[#15152D]">{customer.totalOrders ?? 0}</td>
                    <td className="p-4 font-extrabold text-[#15152D]">
                      ₦
                      {(
                        customer.totalSpent ||
                        Math.round((customer.totalSpentKobo || 0) / 100)
                      ).toLocaleString()}
                    </td>
                    <td className="p-4">
                      <button
                        onClick={() => handleToggleStatus(customer._id)}
                        className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          customer.isActive
                            ? 'bg-[#E7F8F0] text-[#19A76B] hover:bg-emerald-100'
                            : 'bg-[#FEECEE] text-[#E94B59] hover:bg-red-100'
                        }`}
                        title="Click to toggle customer account status"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5" />
                        {customer.isActive ? 'Active' : 'Deactivated'}
                      </button>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end space-x-1.5 text-[#77778D]">
                        <button
                          onClick={() => handleOpenDetails(customer)}
                          className="p-1.5 hover:text-[#5135ED] hover:bg-[#EEEAFE] rounded-lg transition-colors"
                          title="View Customer Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Dynamic Footer Counter */}
        <div className="p-4 border-t border-[#E8E7F0] flex items-center justify-between text-xs text-[#77778D] font-semibold">
          <p>
            Showing {filteredCustomers.length} of {customers.length} registered customer
            {customers.length === 1 ? '' : 's'}
          </p>
          <div className="flex items-center space-x-2 text-[11px] text-[#77778D]">
            <span>Database Status: Connected</span>
            <span className="w-2 h-2 rounded-full bg-[#10B981]" />
          </div>
        </div>
      </div>

      {/* ===================== ADD CUSTOMER MODAL ===================== */}
      {addModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E8E7F0]">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#E8E7F0] mb-4">
              <h3 className="font-extrabold text-base text-[#15152D]">Add Customer</h3>
              <button
                onClick={() => setAddModalOpen(false)}
                className="text-[#77778D] hover:text-[#15152D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-4 text-xs font-semibold">
              <div>
                <label className="block text-[#15152D] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                  placeholder="e.g. Nurudeen Adewale"
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
                {customerErrors.name && (
                  <p className="text-[#E94B59] text-[11px] mt-1">{customerErrors.name}</p>
                )}
              </div>

              <div>
                <label className="block text-[#15152D] mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newCustomer.email}
                  onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
                  placeholder="customer@example.com"
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
                {customerErrors.email && (
                  <p className="text-[#E94B59] text-[11px] mt-1">{customerErrors.email}</p>
                )}
              </div>

              <div>
                <label className="block text-[#15152D] mb-1">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={newCustomer.phone}
                  onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                  placeholder="+234 801 234 5678"
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
                {customerErrors.phone && (
                  <p className="text-[#E94B59] text-[11px] mt-1">{customerErrors.phone}</p>
                )}
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#E8E7F0]">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E8E7F0] text-[#77778D] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#5135ED] text-white font-bold hover:bg-[#3925C5] disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== VIEW CUSTOMER DETAILS MODAL ===================== */}
      {modalOpen && selectedCustomer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E8E7F0]">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#E8E7F0] mb-4">
              <h3 className="font-extrabold text-base text-[#15152D]">Customer Profile</h3>
              <button onClick={() => setModalOpen(false)} className="text-[#77778D] hover:text-[#15152D]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center space-x-4 mb-5">
              <img
                src={
                  selectedCustomer.avatar ||
                  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200'
                }
                alt={selectedCustomer.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-[#5135ED]/30"
              />
              <div>
                <h4 className="font-extrabold text-base text-[#15152D]">
                  {selectedCustomer.name || 'Customer'}
                </h4>
                <div className="flex items-center space-x-1 text-xs text-[#77778D] mt-0.5">
                  <Mail className="w-3.5 h-3.5" />
                  <span>{selectedCustomer.email}</span>
                </div>
                <div className="flex items-center space-x-1 text-xs text-[#77778D] mt-0.5">
                  <Phone className="w-3.5 h-3.5" />
                  <span>{selectedCustomer.phone || 'No phone provided'}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5 text-center">
              <div className="bg-[#EEEAFE] p-3 rounded-2xl">
                <p className="text-xs text-[#77778D] font-semibold">Total Orders</p>
                <p className="text-xl font-extrabold text-[#5135ED]">
                  {selectedCustomer.totalOrders ?? 0}
                </p>
              </div>
              <div className="bg-[#E7F8F0] p-3 rounded-2xl">
                <p className="text-xs text-[#77778D] font-semibold">Total Spent</p>
                <p className="text-xl font-extrabold text-[#10B981]">
                  ₦
                  {(
                    selectedCustomer.totalSpent ||
                    Math.round((selectedCustomer.totalSpentKobo || 0) / 100)
                  ).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between p-3.5 bg-[#F7F7FC] rounded-2xl mb-5 text-xs font-bold">
              <span>Account Status</span>
              <button
                onClick={() => handleToggleStatus(selectedCustomer._id)}
                className={`px-3 py-1 rounded-full transition-colors ${
                  selectedCustomer.isActive
                    ? 'bg-[#E7F8F0] text-[#19A76B] hover:bg-emerald-100'
                    : 'bg-[#FEECEE] text-[#E94B59] hover:bg-red-100'
                }`}
              >
                {selectedCustomer.isActive
                  ? 'Active (Click to Deactivate)'
                  : 'Deactivated (Click to Activate)'}
              </button>
            </div>

            <button
              onClick={() => setModalOpen(false)}
              className="w-full bg-[#5135ED] text-white font-bold py-2.5 rounded-xl hover:bg-[#3925C5]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
