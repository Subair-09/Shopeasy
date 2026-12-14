import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Product, Category, Order, Promotion } from '../types';

// Live Vercel Backend URL
export const PRODUCTION_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  'https://backend-subair-09s-projects.vercel.app/api/v1';
export const ALT_PRODUCTION_API_URL =
  'https://backend-9e74cbhds-subair-09s-projects.vercel.app/api/v1';

// Local Development URL
export const DEV_API_URL = Platform.select({
  android: 'http://10.0.2.2:5000/api/v1',
  ios: 'http://localhost:5000/api/v1',
  default: 'http://localhost:5000/api/v1',
});

// Storage keys
const TOKEN_KEY = '@shopeasy_customer_jwt_token';
const CUSTOM_API_URL_KEY = '@shopeasy_custom_api_url';

export let API_URL = PRODUCTION_API_URL;

// Initialize or override active API URL
export const getActiveApiUrl = async (): Promise<string> => {
  try {
    const custom = await AsyncStorage.getItem(CUSTOM_API_URL_KEY);
    if (custom) {
      API_URL = custom;
      return custom;
    }
  } catch {}
  API_URL = PRODUCTION_API_URL;
  return PRODUCTION_API_URL;
};

export const setCustomApiUrl = async (url: string): Promise<void> => {
  API_URL = url;
  await AsyncStorage.setItem(CUSTOM_API_URL_KEY, url);
};

// Auth Token Helpers
export const getStoredToken = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setStoredToken = async (token: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } catch {}
};

export const clearStoredToken = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {}
};

// Generic fetch wrapper with timeout and Bearer auth header
const request = async (endpoint: string, options: RequestInit = {}): Promise<any> => {
  const token = await getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutMs = endpoint.includes('/upload') ? 25000 : 12000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let url = `${API_URL}${endpoint}`;
    let res = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });

    // If initial endpoint redirects to Vercel SSO (302) or returns 502/503/404, try ALT URL
    if ((res.status === 302 || res.status === 404 || res.status >= 500) && API_URL === PRODUCTION_API_URL) {
      const altUrl = `${ALT_PRODUCTION_API_URL}${endpoint}`;
      try {
        const altRes = await fetch(altUrl, {
          ...options,
          headers,
          signal: controller.signal,
        });
        if (altRes.ok || (altRes.status >= 400 && altRes.status < 500 && altRes.status !== 404)) {
          res = altRes;
        }
      } catch {}
    }

    clearTimeout(timeoutId);

    // Detect if Vercel Authentication / SSO gate is active
    if (res.status === 302 || res.url?.includes('vercel.com/sso-api')) {
      throw new Error(
        'Backend is currently protected by Vercel Authentication. Please disable Deployment Protection in your Vercel Dashboard Settings to connect.'
      );
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await res.text().catch(() => '');
      if (text.includes('Protected by Vercel Authentication')) {
        throw new Error(
          'Backend is currently protected by Vercel Authentication. Please disable Deployment Protection in your Vercel Dashboard Settings to connect.'
        );
      }
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}: ${res.statusText}`);
      }
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.message || `Request failed with status ${res.status}`);
    }
    return json;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('Connection timed out. Please check your network connection.');
    }
    throw err;
  }
};

// Data mappers to keep mobile UI state strongly typed
export const mapBackendProductToMobile = (p: any): Product => ({
  id: p._id || p.id,
  name: p.name,
  price: p.discountedPriceKobo ? Math.round(p.discountedPriceKobo / 100) : (p.price || 0),
  originalPrice: p.regularPriceKobo ? Math.round(p.regularPriceKobo / 100) : (p.originalPrice || undefined),
  rating: p.rating || 4.5,
  reviewCount: p.reviewCount || 0,
  image: (p.images && p.images[0]) || p.image || 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=800&q=80',
  category: p.category || 'general',
  description: p.description || '',
  colors: p.colors && p.colors.length > 0 ? p.colors : ['#15152D'],
  sizes: p.sizes && p.sizes.length > 0 ? p.sizes : ['M', 'L'],
  stock: p.stock ?? 0,
  isFeatured: Boolean(p.isFeatured),
  isPopular: (p.salesCount || 0) > 15,
});

export const mapBackendCategoryToMobile = (c: any): Category => ({
  id: c.slug || c.id || c._id,
  name: c.name,
  icon: c.icon || 'grid-outline',
  itemCount: c.productCount || 0,
  countLabel: c.countLabel || `(${c.productCount || 0}+)`,
  image: c.image || 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=80',
  color: '#5135ED',
  backgroundColor: '#F7F7FC',
});

// ==========================================
// 1. Catalog APIs
// ==========================================
export const fetchProductsFromAPI = async (category?: string, search?: string): Promise<Product[] | null> => {
  try {
    let endpoint = '/customer/products?';
    if (category && category !== 'all' && category !== 'All') {
      endpoint += `category=${encodeURIComponent(category.toLowerCase())}&`;
    }
    if (search && search.trim()) {
      endpoint += `search=${encodeURIComponent(search.trim())}&`;
    }
    const json = await request(endpoint);
    if (json?.data?.products && Array.isArray(json.data.products)) {
      return json.data.products.map(mapBackendProductToMobile);
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const fetchProductByIdFromAPI = async (id: string): Promise<{ product: Product; related: Product[] } | null> => {
  try {
    const json = await request(`/customer/products/${id}`);
    if (json?.data?.product) {
      return {
        product: mapBackendProductToMobile(json.data.product),
        related: (json.data.relatedProducts || []).map(mapBackendProductToMobile),
      };
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const fetchCategoriesFromAPI = async (): Promise<Category[] | null> => {
  try {
    const json = await request('/customer/categories');
    if (json?.data?.categories && Array.isArray(json.data.categories)) {
      return json.data.categories.map(mapBackendCategoryToMobile);
    }
    return null;
  } catch (e) {
    return null;
  }
};

// ==========================================
// 2. Store Settings & Promotions
// ==========================================
export const fetchStoreSettingsFromAPI = async (): Promise<{
  storeName: string;
  tagline: string;
  currencySymbol: string;
  standardShippingFee: number;
  freeShippingThreshold: number;
} | null> => {
  try {
    const json = await request('/customer/settings');
    if (json?.data) {
      return {
        storeName: json.data.storeName || 'ShopEasy',
        tagline: json.data.tagline || 'Shop Smart. Live Better.',
        currencySymbol: json.data.currencySymbol || '₦',
        standardShippingFee: Math.round((json.data.standardShippingFeeKobo || 200000) / 100),
        freeShippingThreshold: Math.round((json.data.freeShippingThresholdKobo || 5000000) / 100),
      };
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const fetchPromotionsFromAPI = async (): Promise<Promotion[]> => {
  try {
    const json = await request('/customer/promotions');
    const rawPromotions = json?.data?.promotions;
    if (!Array.isArray(rawPromotions)) {
      return [];
    }
    return rawPromotions
      .filter((p: any) => p && p.code && p.isActive !== false)
      .map((p: any): Promotion => ({
        id: p._id || p.id || p.code,
        code: String(p.code).toUpperCase(),
        description: p.description || undefined,
        discountPercentage:
          typeof p.discountPercentage === 'number' && p.discountPercentage > 0
            ? p.discountPercentage
            : undefined,
        fixedDiscountNaira:
          typeof p.fixedDiscountKobo === 'number' && p.fixedDiscountKobo > 0
            ? Math.round(p.fixedDiscountKobo / 100)
            : undefined,
        minOrderValueNaira:
          typeof p.minOrderValueKobo === 'number' && p.minOrderValueKobo > 0
            ? Math.round(p.minOrderValueKobo / 100)
            : undefined,
        maxDiscountNaira:
          typeof p.maxDiscountKobo === 'number' && p.maxDiscountKobo > 0
            ? Math.round(p.maxDiscountKobo / 100)
            : undefined,
        usageLimit: typeof p.usageLimit === 'number' && p.usageLimit > 0 ? p.usageLimit : undefined,
        usageCount: typeof p.usageCount === 'number' ? p.usageCount : 0,
        isActive: Boolean(p.isActive),
        expiresAt: p.expiresAt || undefined,
      }));
  } catch {
    return [];
  }
};

export const validatePromoCodeAPI = async (
  code: string,
  subtotalNaira: number
): Promise<{ success: boolean; discountNaira: number; message: string }> => {
  try {
    const json = await request('/customer/promotions/validate', {
      method: 'POST',
      body: JSON.stringify({
        code,
        cartTotalKobo: Math.round(subtotalNaira * 100),
      }),
    });
    return {
      success: true,
      discountNaira: json.data?.discountNaira || 0,
      message: json.message || 'Promo code applied!',
    };
  } catch (e: any) {
    return {
      success: false,
      discountNaira: 0,
      message: e.message || 'Invalid or expired promo code',
    };
  }
};

// ==========================================
// 3. Customer Auth APIs
// ==========================================
export const loginCustomerAPI = async (email: string, password: string): Promise<any> => {
  const json = await request('/customer/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });
  if (json?.data?.accessToken) {
    await setStoredToken(json.data.accessToken);
  }
  return json?.data;
};

export const registerCustomerAPI = async (
  name: string,
  email: string,
  phone: string,
  password: string
): Promise<any> => {
  const json = await request('/customer/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      password,
    }),
  });
  if (json?.data?.accessToken) {
    await setStoredToken(json.data.accessToken);
  }
  return json?.data;
};

export const verifyCustomerOtpAPI = async (email: string, code: string): Promise<any> => {
  const json = await request('/customer/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      code: code.trim(),
    }),
  });
  if (json?.data?.accessToken) {
    await setStoredToken(json.data.accessToken);
  }
  return json?.data;
};

export const resendCustomerOtpAPI = async (email: string): Promise<any> => {
  const json = await request('/customer/auth/resend-otp', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
    }),
  });
  return json?.data;
};

export const fetchCustomerProfileAPI = async (): Promise<any> => {
  const json = await request('/customer/auth/profile');
  return json?.data?.customer || null;
};

export const updateCustomerProfileAPI = async (profileData: {
  name?: string;
  phone?: string;
  avatar?: string;
}): Promise<any> => {
  const json = await request('/customer/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(profileData),
  });
  return json?.data?.customer || null;
};

export const uploadCustomerAvatarAPI = async (
  base64: string,
  mimeType: string = 'image/jpeg'
): Promise<string> => {
  const json = await request('/customer/upload', {
    method: 'POST',
    body: JSON.stringify({
      base64,
      mimeType,
      folder: 'shopeasy/avatars',
    }),
  });
  if (!json?.success || !json?.data?.url) {
    throw new Error(json?.message || 'Unable to upload profile picture.');
  }
  return json.data.url;
};

export const addCustomerAddressAPI = async (address: {
  title: string;
  street: string;
  city: string;
  state: string;
  formattedAddress?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
}): Promise<any[] | null> => {
  const json = await request('/customer/auth/address', {
    method: 'POST',
    body: JSON.stringify(address),
  });
  return json?.data?.addresses || null;
};

export const setDefaultCustomerAddressAPI = async (addressId: string): Promise<any[] | null> => {
  const json = await request(`/customer/auth/address/${addressId}/default`, {
    method: 'PATCH',
  });
  return json?.data?.addresses || null;
};

export const deleteCustomerAddressAPI = async (addressId: string): Promise<any[] | null> => {
  const json = await request(`/customer/auth/address/${addressId}`, {
    method: 'DELETE',
  });
  return json?.data?.addresses || null;
};

// ==========================================
// 4. Customer Orders APIs
// ==========================================
export const createCustomerOrderAPI = async (orderPayload: {
  items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    image: string;
    selectedColor?: string;
    selectedSize?: string;
  }>;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  deliveryAddress: string;
  deliveryMethod?: 'standard' | 'express';
  paymentMethod: string;
  promoCode?: string;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  state?: string;
  formattedAddress?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
}): Promise<any> => {
  const backendPayload = {
    items: orderPayload.items.map((it) => ({
      productId: it.productId,
      product: it.productId,
      name: it.name,
      priceKobo: Math.round(it.price * 100),
      quantity: it.quantity,
      image: it.image,
      selectedColor: it.selectedColor,
      selectedSize: it.selectedSize,
    })),
    shippingAddress: {
      fullName: orderPayload.customerName || 'Customer',
      phone: orderPayload.customerPhone || '',
      street: orderPayload.deliveryAddress,
      addressLine1: orderPayload.deliveryAddress,
      formattedAddress: orderPayload.formattedAddress || orderPayload.deliveryAddress,
      placeId: orderPayload.placeId || '',
      latitude: orderPayload.latitude,
      longitude: orderPayload.longitude,
      city: orderPayload.city || 'Lagos',
      state: orderPayload.state || 'Lagos State',
      postalCode: '100001',
      country: 'Nigeria',
    },
    deliveryMethod: orderPayload.deliveryMethod || 'standard',
    paymentMethod: orderPayload.paymentMethod,
    subtotalKobo: Math.round(orderPayload.subtotal * 100),
    shippingFeeKobo: Math.round(orderPayload.deliveryFee * 100),
    discountKobo: Math.round(orderPayload.discount * 100),
    totalKobo: Math.round(orderPayload.total * 100),
    promoCode: orderPayload.promoCode,
  };

  const json = await request('/customer/orders', {
    method: 'POST',
    body: JSON.stringify(backendPayload),
  });
  return json?.data?.order || null;
};

export const fetchCustomerOrdersAPI = async (): Promise<Order[] | null> => {
  try {
    const json = await request('/customer/orders');
    if (json?.data?.orders && Array.isArray(json.data.orders)) {
      return json.data.orders.map((o: any) => ({
        id: o.orderId || o.orderNumber || o._id,
        mongoId: o._id,
        date: new Date(o.createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        status: o.orderStatus || 'Pending',
        trackingNumber: o.trackingNumber || `TRK-${o.orderNumber || '000'}`,
        deliveryAddress: typeof o.shippingAddress === 'string'
          ? o.shippingAddress
          : `${o.shippingAddress?.street || o.shippingAddress?.addressLine1 || ''}, ${o.shippingAddress?.city || ''}`,
        paymentMethod: o.paymentMethod || 'Paystack',
        paymentStatus: o.paymentStatus || 'Pending',
        paymentReference: o.paymentReference,
        subtotal: Math.round((o.subtotalKobo || 0) / 100),
        deliveryFee: Math.round((o.shippingFeeKobo || o.deliveryFeeKobo || 0) / 100),
        discount: Math.round((o.discountKobo || 0) / 100),
        total: Math.round((o.totalKobo || 0) / 100),
        estimatedDelivery: 'Estimated 2-3 business days',
        items: (o.items || []).map((it: any) => ({
          productId: it.product?._id || it.product || it.productId || 'prod',
          name: it.name,
          price: Math.round((it.priceKobo || it.unitPriceKobo || 0) / 100),
          quantity: it.quantity || 1,
          image: it.image || 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80',
          selectedColor: it.selectedColor,
          selectedSize: it.selectedSize,
        })),
      }));
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const cancelCustomerOrderAPI = async (orderId: string, reason?: string): Promise<any> => {
  const json = await request(`/customer/orders/${orderId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason || 'Customer requested cancellation' }),
  });
  return json?.data?.order || null;
};

// ==========================================
// 5. Reviews, Notifications & Support Tickets
// ==========================================
export const fetchProductReviewsAPI = async (productId: string): Promise<any[] | null> => {
  try {
    const json = await request(`/customer/products/${productId}/reviews`);
    return json?.data?.reviews || null;
  } catch {
    return null;
  }
};

export const submitProductReviewAPI = async (
  productId: string,
  rating: number,
  comment: string
): Promise<any> => {
  const json = await request(`/customer/products/${productId}/reviews`, {
    method: 'POST',
    body: JSON.stringify({ rating, comment }),
  });
  return json?.data?.review || null;
};

export const fetchNotificationsAPI = async (): Promise<{ notifications: any[]; unreadCount: number } | null> => {
  try {
    const json = await request('/customer/notifications');
    return json?.data || null;
  } catch {
    return null;
  }
};

export const markNotificationReadAPI = async (id: string): Promise<boolean> => {
  try {
    await request(`/customer/notifications/${id}/read`, { method: 'PATCH' });
    return true;
  } catch {
    return false;
  }
};

export const submitSupportTicketAPI = async (ticket: {
  subject: string;
  message: string;
  priority?: string;
}): Promise<any> => {
  const json = await request('/customer/support/tickets', {
    method: 'POST',
    body: JSON.stringify(ticket),
  });
  return json?.data?.ticket || null;
};

export const fetchSupportTicketsAPI = async (): Promise<any[] | null> => {
  try {
    const json = await request('/customer/support/tickets');
    return json?.data?.tickets || null;
  } catch {
    return null;
  }
};

export const fetchPaystackConfigAPI = async (): Promise<{
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  publicKey: string;
} | null> => {
  try {
    const json = await request('/payments/config');
    return json?.data || null;
  } catch {
    return null;
  }
};

export const initializePaystackPaymentAPI = async (
  orderId: string,
  callbackUrl?: string
): Promise<{
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amountKobo: number;
  publicKey?: string;
}> => {
  const json = await request('/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ orderId, callbackUrl }),
  });
  if (!json?.success || !json?.data?.authorizationUrl) {
    throw new Error(json?.message || 'Unable to initialize Paystack checkout.');
  }
  return json.data;
};

export const verifyPaystackPaymentAPI = async (
  reference: string
): Promise<{
  success: boolean;
  paid: boolean;
  status: string;
  message?: string;
  data?: {
    reference: string;
    status: string;
    channel?: string;
    amountNaira?: number;
    paidAt?: string;
    order?: any;
  };
}> => {
  const json = await request(`/payments/verify/${encodeURIComponent(reference)}`);
  return {
    success: Boolean(json?.success),
    paid: Boolean(json?.paid || json?.data?.status === 'success'),
    status: json?.status || json?.data?.status || 'pending',
    message: json?.message,
    data: json?.data,
  };
};

// ==========================================
// 6. Check Backend Health
// ==========================================
export const checkBackendHealth = async (): Promise<{ isConnected: boolean; message: string }> => {
  try {
    const json = await request('/health');
    return { isConnected: json?.status === 'ok', message: 'Online' };
  } catch (e: any) {
    return { isConnected: false, message: e.message || 'Offline' };
  }
};
