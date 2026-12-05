import React, { useState, useEffect } from 'react';
import {
  Grid,
  Box,
  PauseCircle,
  Package,
  Plus,
  Search,
  LayoutGrid,
  List,
  Eye,
  Edit2,
  Trash2,
  X,
  Upload,
  ArrowUpRight,
  Image as ImageIcon,
} from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { apiClient } from '../services/api';

export const Categories: React.FC = () => {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Statuses');
  const [sortBy, setSortBy] = useState('Latest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [categoryErrors, setCategoryErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    image: '',
  });
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/categories');
      if (res.data?.success && res.data?.data?.categories) {
        setCategories(res.data.data.categories);
      } else {
        setCategories([]);
      }
    } catch {
      setCategories([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setEditingCategory(null);
    setCategoryErrors({});
    setFormData({
      name: '',
      description: '',
      image: '',
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (c: any) => {
    setEditingCategory(c);
    setCategoryErrors({});
    setFormData({
      name: c.name,
      description: c.description || '',
      image: c.image || '',
    });
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this category?')) return;
    try {
      await apiClient.delete(`/categories/${id}`);
      setCategories((prev) => prev.filter((c) => c._id !== id));
    } catch (e: any) {
      alert(e.response?.data?.message || 'Failed to delete category');
    }
  };

  const validateCategory = () => {
    const errs: Record<string, string> = {};
    if (!formData.name.trim()) errs.name = 'Category name is required';
    setCategoryErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCategory()) return;

    setSubmitting(true);
    try {
      if (editingCategory) {
        await apiClient.put(`/categories/${editingCategory._id}`, formData);
      } else {
        await apiClient.post('/categories', formData);
      }
      await fetchCategories();
      setModalOpen(false);
      setCategoryErrors({});
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to save category');
    } finally {
      setSubmitting(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const form = new FormData();
    form.append('image', file);
    form.append('folder', 'shopeasy/categories');

    try {
      const res = await apiClient.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.success && res.data?.data?.url) {
        setFormData((prev) => ({ ...prev, image: res.data.data.url }));
      }
    } catch {
      const objectUrl = URL.createObjectURL(file);
      setFormData((prev) => ({ ...prev, image: objectUrl }));
    } finally {
      setIsUploading(false);
    }
  };

  const filteredCategories = categories
    .filter((c) => {
      if (search.trim() && !c.name.toLowerCase().includes(search.toLowerCase().trim())) return false;
      if (statusFilter === 'Active' && !c.isActive) return false;
      if (statusFilter === 'Inactive' && c.isActive) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'Name A-Z') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'Products: High to Low') return (b.productCount || 0) - (a.productCount || 0);
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

  // Dynamic metrics computed from real database data
  const totalCategoriesCount = categories.length;
  const activeCategoriesCount = categories.filter((c) => c.isActive !== false).length;
  const inactiveCategoriesCount = categories.filter((c) => c.isActive === false).length;
  const totalCategoryProducts = categories.reduce((sum, c) => sum + (c.productCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* ===================== PAGE HEADER ===================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#15152D] tracking-tight">Categories</h1>
          <p className="text-xs text-[#77778D] font-medium mt-0.5">
            Real product categories stored in the ShopEasy database.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="bg-[#5135ED] hover:bg-[#3925C5] text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md shadow-[#5135ED]/20 flex items-center space-x-1.5 transition-transform active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Add Category</span>
        </button>
      </div>

      {/* ===================== 4 METRICS CARDS (LIVE DATABASE DATA) ===================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#5135ED]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center shrink-0">
              <Grid className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Total Categories</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : totalCategoriesCount.toLocaleString()}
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
              <Box className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Active Categories</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : activeCategoriesCount.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#19A76B] flex items-center mt-0.5">
                <ArrowUpRight className="w-3 h-3 mr-0.5" />
                <span>
                  {totalCategoriesCount > 0
                    ? Math.round((activeCategoriesCount / totalCategoriesCount) * 100)
                    : 0}% active
                </span>
              </p>
            </div>
          </div>
          <Sparkline color="green" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#F59E0B]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF8E7] text-[#F59E0B] flex items-center justify-center shrink-0">
              <PauseCircle className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Inactive Categories</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : inactiveCategoriesCount.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#77778D] flex items-center mt-0.5">
                <span>Hidden from app</span>
              </p>
            </div>
          </div>
          <Sparkline color="orange" />
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#E8E7F0] shadow-soft flex items-center justify-between transition-all hover:border-[#3B82F6]/40">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#EBF3FF] text-[#3B82F6] flex items-center justify-center shrink-0">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77778D]">Catalog Products</p>
              <h3 className="text-xl font-extrabold text-[#15152D] mt-0.5">
                {loading ? '...' : totalCategoryProducts.toLocaleString()}
              </h3>
              <p className="text-[11px] font-bold text-[#3B82F6] flex items-center mt-0.5">
                <span>In categories</span>
              </p>
            </div>
          </div>
          <Sparkline color="blue" />
        </div>
      </div>

      {/* ===================== FILTER BAR ===================== */}
      <div className="bg-white rounded-2xl p-4 border border-[#E8E7F0] shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#77778D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search categories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#F7F7FC] text-[#15152D] text-xs rounded-xl pl-10 pr-4 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
          />
        </div>

        <div className="flex items-center space-x-2.5 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#F7F7FC] border border-[#E8E7F0] rounded-xl px-3 py-2 text-[#15152D] font-semibold focus:outline-none"
          >
            <option>All Statuses</option>
            <option>Active</option>
            <option>Inactive</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-[#F7F7FC] border border-[#E8E7F0] rounded-xl px-3 py-2 text-[#15152D] font-semibold focus:outline-none"
          >
            <option value="Latest">Sort by: Latest</option>
            <option value="Name A-Z">Name A-Z</option>
            <option value="Products: High to Low">Products: High to Low</option>
          </select>

          <div className="flex items-center bg-[#F7F7FC] p-1 rounded-xl border border-[#E8E7F0]">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg ${viewMode === 'grid' ? 'bg-[#5135ED] text-white' : 'text-[#77778D]'}`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg ${viewMode === 'list' ? 'bg-[#5135ED] text-white' : 'text-[#77778D]'}`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ===================== EMPTY STATE OR CATEGORIES VIEW ===================== */}
      {!loading && filteredCategories.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-[#E8E7F0] shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-[#EEEAFE] text-[#5135ED] flex items-center justify-center mx-auto mb-3">
            <Grid className="w-7 h-7" />
          </div>
          <h3 className="font-extrabold text-sm text-[#15152D]">No categories found</h3>
          <p className="text-xs text-[#77778D] mt-1 max-w-sm mx-auto">
            {search || statusFilter !== 'All Statuses'
              ? 'No categories matched your current filter or search query.'
              : 'No categories are currently in your database. Click Add Category to create your first category.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {filteredCategories.map((cat) => {
            const count = cat.productCount || 0;
            return (
              <div
                key={cat._id}
                className="bg-white rounded-2xl p-4 border border-[#E8E7F0] shadow-soft hover:shadow-card transition-all flex flex-col justify-between group relative"
              >
                {/* Active Status Badge */}
                <div className="flex justify-end mb-2">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.isActive ? 'bg-[#E7F8F0] text-[#19A76B]' : 'bg-[#FEECEE] text-[#E94B59]'}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current mr-1" />
                    {cat.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {/* Category Image */}
                <div className="w-full h-36 bg-[#F7F7FC] rounded-2xl flex items-center justify-center p-2 mb-3 overflow-hidden">
                  {cat.image ? (
                    <img
                      src={cat.image}
                      alt={cat.name}
                      className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <ImageIcon className="w-8 h-8 text-[#C4C4D4]" />
                  )}
                </div>

                {/* Title & Count */}
                <div className="text-center mb-3">
                  <h4 className="font-extrabold text-sm text-[#15152D]">{cat.name}</h4>
                  <p className="text-xs text-[#77778D] font-medium mt-0.5">
                    {count} {count === 1 ? 'Product' : 'Products'}
                  </p>
                </div>

                {/* Action Bar */}
                <div className="flex items-center justify-between pt-3 border-t border-[#E8E7F0] text-xs font-semibold text-[#77778D]">
                  <button onClick={() => handleOpenEdit(cat)} className="hover:text-[#5135ED] flex items-center space-x-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>
                  <button onClick={() => handleOpenEdit(cat)} className="hover:text-[#5135ED] flex items-center space-x-1">
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button onClick={() => handleDelete(cat._id)} className="hover:text-[#E94B59] flex items-center space-x-1">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8E7F0] shadow-soft overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F7FC] text-[#77778D] font-bold border-b border-[#E8E7F0]">
              <tr>
                <th className="p-4">Category</th>
                <th className="p-4">Slug</th>
                <th className="p-4">Products</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E7F0]">
              {filteredCategories.map((cat) => (
                <tr key={cat._id} className="hover:bg-gray-50/60">
                  <td className="p-4 flex items-center space-x-3">
                    {cat.image ? (
                      <img src={cat.image} alt={cat.name} className="w-9 h-9 rounded-lg object-contain bg-[#F7F7FC] p-1 border border-[#E8E7F0]" />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-[#F7F7FC] text-[#77778D] flex items-center justify-center border border-[#E8E7F0]">
                        <Grid className="w-4 h-4" />
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-[#15152D]">{cat.name}</p>
                      {cat.description && <p className="text-[11px] text-[#77778D] truncate max-w-xs">{cat.description}</p>}
                    </div>
                  </td>
                  <td className="p-4 text-[#77778D] font-mono">{cat.slug}</td>
                  <td className="p-4 font-bold text-[#15152D]">{cat.productCount || 0}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${cat.isActive ? 'bg-[#E7F8F0] text-[#19A76B]' : 'bg-[#FEECEE] text-[#E94B59]'}`}>
                      {cat.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="p-4 text-right space-x-3">
                    <button onClick={() => handleOpenEdit(cat)} className="text-[#5135ED] font-bold hover:underline">
                      Edit
                    </button>
                    <button onClick={() => handleDelete(cat._id)} className="text-[#E94B59] font-bold hover:underline">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Dynamic Footer */}
      <div className="p-4 bg-white rounded-2xl border border-[#E8E7F0] flex items-center justify-between text-xs text-[#77778D] font-semibold">
        <p>
          Showing <strong className="text-[#15152D] font-bold">{filteredCategories.length}</strong> of{' '}
          <strong className="text-[#15152D] font-bold">{categories.length}</strong>{' '}
          {categories.length === 1 ? 'category' : 'categories'}
        </p>
        <span className="text-[11px] text-[#77778D]">Database synchronized</span>
      </div>

      {/* ===================== ADD / EDIT CATEGORY MODAL ===================== */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#E8E7F0]">
            <div className="flex items-center justify-between pb-3.5 border-b border-[#E8E7F0] mb-4">
              <h3 className="font-extrabold text-base text-[#15152D]">
                {editingCategory ? 'Edit Category' : 'Add New Category'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-[#77778D] hover:text-[#15152D]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs font-semibold">
              <div>
                <label className="block text-[#15152D] mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Enter category name"
                  className="w-full bg-[#F7F7FC] rounded-xl px-3.5 py-2.5 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
                {categoryErrors.name && (
                  <p className="text-[#E94B59] text-[11px] mt-1">{categoryErrors.name}</p>
                )}
              </div>

              <div>
                <label className="block text-[#15152D] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Enter category description"
                  className="w-full bg-[#F7F7FC] rounded-xl p-3 border border-[#E8E7F0] focus:outline-none focus:border-[#5135ED]"
                />
              </div>

              {/* Cloudinary Upload */}
              <div>
                <label className="block text-[#15152D] mb-1.5">Category Image (Cloudinary)</label>
                <div className="flex items-center space-x-3">
                  {formData.image ? (
                    <img src={formData.image} alt="Preview" className="w-12 h-12 rounded-xl object-contain bg-[#F7F7FC] border border-[#E8E7F0] p-1" />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#F7F7FC] border border-[#E8E7F0] flex items-center justify-center text-[#77778D]">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  )}
                  <label className="cursor-pointer bg-[#EEEAFE] hover:bg-[#5135ED]/15 text-[#5135ED] px-4 py-2 rounded-xl flex items-center space-x-2 transition-colors">
                    <Upload className="w-4 h-4" />
                    <span>{isUploading ? 'Uploading...' : 'Upload Image'}</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#E8E7F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E8E7F0] text-[#77778D] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#5135ED] text-white font-bold hover:bg-[#3925C5] disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : editingCategory ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
