import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserProfile, Address } from '../types';
import {
  loginCustomerAPI,
  registerCustomerAPI,
  verifyCustomerOtpAPI,
  resendCustomerOtpAPI,
  clearStoredToken,
  fetchCustomerProfileAPI,
  updateCustomerProfileAPI,
  addCustomerAddressAPI,
  setDefaultCustomerAddressAPI,
  deleteCustomerAddressAPI,
} from '../services/api';

const mapBackendAddresses = (rawList: any[] = []): Address[] =>
  (rawList || []).map((a: any, idx: number) => ({
    id: String(a._id || a.id || `addr-${idx}`),
    title: a.title || 'Address',
    street: a.street || a.addressLine1 || '',
    city: a.city || '',
    state: a.state || '',
    formattedAddress: a.formattedAddress || undefined,
    placeId: a.placeId || undefined,
    latitude: typeof a.latitude === 'number' ? a.latitude : undefined,
    longitude: typeof a.longitude === 'number' ? a.longitude : undefined,
    isDefault: Boolean(a.isDefault),
  }));

export interface AuthResult {
  success: boolean;
  message?: string;
  requiresOtp?: boolean;
  email?: string;
  debugOtp?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasCompletedOnboarding: boolean;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (name: string, email: string, phone: string, password: string) => Promise<AuthResult>;
  verifyOtp: (email: string, code: string) => Promise<AuthResult>;
  resendOtp: (email: string) => Promise<{ success: boolean; message?: string; debugOtp?: string }>;
  logout: () => Promise<void>;
  updateProfile: (updatedData: Partial<UserProfile>) => Promise<void>;
  addAddress: (addr: {
    title: string;
    street: string;
    city: string;
    state: string;
    formattedAddress?: string;
    placeId?: string;
    latitude?: number;
    longitude?: number;
    isDefault?: boolean;
  }) => Promise<Address | null>;
  setDefaultAddress: (addressId: string) => Promise<void>;
  deleteAddress: (addressId: string) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  resetOnboarding: () => Promise<void>;
}

const USER_STORAGE_KEY = '@shopeasy_user_v2';
const ONBOARDING_STORAGE_KEY = '@shopeasy_onboarded_v2';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    loadStoredData();
  }, []);

  const loadStoredData = async () => {
    try {
      const [storedUser, storedOnboarded] = await Promise.all([
        AsyncStorage.getItem(USER_STORAGE_KEY),
        AsyncStorage.getItem(ONBOARDING_STORAGE_KEY),
      ]);

      if (storedOnboarded === 'true') {
        setHasCompletedOnboarding(true);
      }

      if (storedUser) {
        const parsed = JSON.parse(storedUser);
        setUser(parsed);
        setIsAuthenticated(true);

        // Verify session with backend to ensure account is not suspended by admin
        fetchCustomerProfileAPI()
          .then((liveCust) => {
            if (liveCust) {
              const updatedUser: UserProfile = {
                id: liveCust._id || liveCust.id,
                name: liveCust.name || parsed.name,
                email: liveCust.email || parsed.email,
                phone: liveCust.phone || parsed.phone,
                avatar: liveCust.avatar || parsed.avatar,
                isPremium: Boolean(liveCust.isVip),
                addresses:
                  (liveCust.addresses || liveCust.addressList || []).length > 0
                    ? mapBackendAddresses(liveCust.addresses || liveCust.addressList)
                    : parsed.addresses || [],
              };
              setUser(updatedUser);
              AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser)).catch(() => {});
            }
          })
          .catch((err) => {
            // If backend says 401 or deactivated, log user out immediately
            if (err.message?.includes('401') || err.message?.includes('disabled') || err.message?.includes('deactivated')) {
              logout();
            }
          });
      } else {
        setUser(null);
        setIsAuthenticated(false);
      }
    } catch (error) {
      setUser(null);
      setIsAuthenticated(false);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string): Promise<AuthResult> => {
    setIsLoading(true);
    try {
      if (!email?.trim() || !password) {
        return { success: false, message: 'Please enter both your email address and password.' };
      }

      const liveData = await loginCustomerAPI(email.trim().toLowerCase(), password);

      if (liveData?.requiresOtp) {
        return {
          success: true,
          requiresOtp: true,
          email: liveData.email || email.trim().toLowerCase(),
          message: liveData.message || 'Verification code sent to your email.',
          debugOtp: liveData.debugOtp,
        };
      }

      if (liveData?.customer) {
        const cust = liveData.customer;
        const addresses = mapBackendAddresses(cust.addresses || cust.addressList || []);

        const loggedInUser: UserProfile = {
          id: cust._id || cust.id,
          name: cust.name || email.split('@')[0],
          email: cust.email || email,
          phone: cust.phone || '',
          avatar: cust.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
          isPremium: Boolean(cust.isVip),
          addresses,
        };
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(loggedInUser));
        setUser(loggedInUser);
        setIsAuthenticated(true);
        return { success: true, message: 'Login successful' };
      }
      return { success: false, message: 'Invalid credentials. Only registered customers can log in.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Login failed. Please verify your credentials and try again.' };
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (
    name: string,
    email: string,
    phone: string,
    password: string
  ): Promise<AuthResult> => {
    setIsLoading(true);
    try {
      if (!name?.trim() || !email?.trim() || !password) {
        return { success: false, message: 'Full name, email address, and password are required.' };
      }

      const liveData = await registerCustomerAPI(name, email, phone, password);

      if (liveData?.requiresOtp) {
        return {
          success: true,
          requiresOtp: true,
          email: liveData.email || email.trim().toLowerCase(),
          message: liveData.message || 'Verification code sent to your email.',
          debugOtp: liveData.debugOtp,
        };
      }

      if (liveData?.customer) {
        const cust = liveData.customer;
        const newUser: UserProfile = {
          id: cust._id || cust.id,
          name: cust.name || name,
          email: cust.email || email,
          phone: cust.phone || phone,
          avatar: cust.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
          isPremium: false,
          addresses: [],
        };
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
        setUser(newUser);
        setIsAuthenticated(true);
        return { success: true, message: 'Account created successfully' };
      }
      return { success: false, message: 'Unable to create account. Please try again.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Unable to create account. Please check your details and try again.' };
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOtp = async (email: string, code: string): Promise<AuthResult> => {
    setIsLoading(true);
    try {
      if (!email?.trim() || !code?.trim()) {
        return { success: false, message: 'Please enter the 6-digit verification code.' };
      }

      const liveData = await verifyCustomerOtpAPI(email.trim().toLowerCase(), code.trim());
      if (liveData?.customer) {
        const cust = liveData.customer;
        const addresses = mapBackendAddresses(cust.addresses || cust.addressList || []);

        const verifiedUser: UserProfile = {
          id: cust._id || cust.id,
          name: cust.name || email.split('@')[0],
          email: cust.email || email,
          phone: cust.phone || '',
          avatar: cust.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
          isPremium: Boolean(cust.isVip),
          addresses,
        };
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(verifiedUser));
        setUser(verifiedUser);
        setIsAuthenticated(true);
        return { success: true, message: 'Verification successful!' };
      }
      return { success: false, message: 'Verification failed. Please check your code.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Invalid or expired verification code.' };
    } finally {
      setIsLoading(false);
    }
  };

  const resendOtp = async (email: string): Promise<{ success: boolean; message?: string; debugOtp?: string }> => {
    try {
      const res = await resendCustomerOtpAPI(email.trim().toLowerCase());
      return {
        success: true,
        message: 'A new 6-digit verification code has been sent to your email.',
        debugOtp: res?.debugOtp,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Failed to resend code. Please try again.',
      };
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await Promise.all([
        AsyncStorage.removeItem(USER_STORAGE_KEY),
        clearStoredToken(),
      ]);
      setUser(null);
      setIsAuthenticated(false);
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (updatedData: Partial<UserProfile>) => {
    if (!user) return;
    const liveCust = await updateCustomerProfileAPI({
      name: updatedData.name,
      phone: updatedData.phone,
      avatar: updatedData.avatar,
    });
    const updated: UserProfile = {
      ...user,
      ...updatedData,
      name: liveCust?.name || updatedData.name || user.name,
      phone: liveCust?.phone !== undefined ? liveCust.phone : (updatedData.phone ?? user.phone),
      avatar: liveCust?.avatar || updatedData.avatar || user.avatar,
    };
    setUser(updated);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated));
  };

  const addAddress = async (addr: {
    title: string;
    street: string;
    city: string;
    state: string;
    formattedAddress?: string;
    placeId?: string;
    latitude?: number;
    longitude?: number;
    isDefault?: boolean;
  }): Promise<Address | null> => {
    if (!user) return null;

    const shouldBeDefault = Boolean(addr.isDefault) || (user.addresses || []).length === 0;
    let savedAddress: Address = {
      id: `addr-${Date.now()}`,
      title: addr.title.trim() || 'Home',
      street: addr.street.trim(),
      city: addr.city.trim(),
      state: addr.state.trim(),
      formattedAddress: addr.formattedAddress,
      placeId: addr.placeId,
      latitude: addr.latitude,
      longitude: addr.longitude,
      isDefault: shouldBeDefault,
    };

    try {
      const serverAddresses = await addCustomerAddressAPI({
        ...addr,
        isDefault: shouldBeDefault,
      });
      if (Array.isArray(serverAddresses) && serverAddresses.length > 0) {
        const mapped = mapBackendAddresses(serverAddresses);
        const updatedUser: UserProfile = { ...user, addresses: mapped };
        setUser(updatedUser);
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
        return mapped[mapped.length - 1] || savedAddress;
      }
    } catch {
      // Fallback to local update if offline
    }

    const baseAddresses = shouldBeDefault
      ? (user.addresses || []).map((a) => ({ ...a, isDefault: false }))
      : [...(user.addresses || [])];
    const updatedAddresses = [...baseAddresses, savedAddress];
    const updatedUser: UserProfile = { ...user, addresses: updatedAddresses };
    setUser(updatedUser);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
    return savedAddress;
  };

  const setDefaultAddress = async (addressId: string) => {
    if (!user) return;
    const optimistic = (user.addresses || []).map((a) => ({
      ...a,
      isDefault: a.id === addressId,
    }));
    const optimisticUser = { ...user, addresses: optimistic };
    setUser(optimisticUser);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(optimisticUser));

    try {
      const serverAddresses = await setDefaultCustomerAddressAPI(addressId);
      if (Array.isArray(serverAddresses)) {
        const mapped = mapBackendAddresses(serverAddresses);
        const syncedUser = { ...user, addresses: mapped };
        setUser(syncedUser);
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(syncedUser));
      }
    } catch {
      // Keep local update if offline or local-only ID
    }
  };

  const deleteAddress = async (addressId: string) => {
    if (!user) return;
    const filtered = (user.addresses || []).filter((a) => a.id !== addressId);
    if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
      filtered[0] = { ...filtered[0], isDefault: true };
    }
    const optimisticUser = { ...user, addresses: filtered };
    setUser(optimisticUser);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(optimisticUser));

    try {
      const serverAddresses = await deleteCustomerAddressAPI(addressId);
      if (Array.isArray(serverAddresses)) {
        const mapped = mapBackendAddresses(serverAddresses);
        const syncedUser = { ...user, addresses: mapped };
        setUser(syncedUser);
        await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(syncedUser));
      }
    } catch {
      // Keep local update if offline or local-only ID
    }
  };

  const completeOnboarding = async () => {
    setHasCompletedOnboarding(true);
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
  };

  const resetOnboarding = async () => {
    setHasCompletedOnboarding(false);
    await AsyncStorage.removeItem(ONBOARDING_STORAGE_KEY);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoading,
        hasCompletedOnboarding,
        login,
        register,
        verifyOtp,
        resendOtp,
        logout,
        updateProfile,
        addAddress,
        setDefaultAddress,
        deleteAddress,
        completeOnboarding,
        resetOnboarding,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
