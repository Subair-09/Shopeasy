import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Order } from '../types';
import { createCustomerOrderAPI, fetchCustomerOrdersAPI, cancelCustomerOrderAPI } from '../services/api';

export interface PlaceOrderInput extends Omit<Order, 'id' | 'date' | 'trackingNumber'> {
  deliveryMethod?: 'standard' | 'express';
  promoCode?: string;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  state?: string;
  formattedAddress?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
}

interface OrdersContextType {
  orders: Order[];
  placeOrder: (orderData: PlaceOrderInput) => Promise<Order>;
  getOrderById: (id: string) => Order | undefined;
  cancelOrder: (orderId: string, reason?: string) => Promise<boolean>;
  refreshOrders: () => Promise<void>;
  isLoading: boolean;
}

const ORDERS_STORAGE_KEY = '@shopeasy_orders_v2';

const OrdersContext = createContext<OrdersContextType | undefined>(undefined);

export const OrdersProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    loadOrders();
  }, []);

  const loadOrders = async () => {
    setIsLoading(true);
    try {
      // 1. Try local cache first for instant UI response
      const stored = await AsyncStorage.getItem(ORDERS_STORAGE_KEY);
      if (stored) {
        setOrders(JSON.parse(stored));
      }

      // 2. Fetch authoritative real orders directly from MongoDB
      const liveOrders = await fetchCustomerOrdersAPI();
      if (liveOrders) {
        setOrders(liveOrders);
        await AsyncStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(liveOrders));
      }
    } catch {
      // Keep existing state
    } finally {
      setIsLoading(false);
    }
  };

  const refreshOrders = async () => {
    await loadOrders();
  };

  const placeOrder = async (orderData: PlaceOrderInput): Promise<Order> => {
    const dateStr = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    // Persist directly to MongoDB backend (authoritative source of truth)
    const liveOrder = await createCustomerOrderAPI({
      items: orderData.items,
      subtotal: orderData.subtotal,
      deliveryFee: orderData.deliveryFee,
      discount: orderData.discount,
      total: orderData.total,
      deliveryAddress: orderData.deliveryAddress,
      deliveryMethod: orderData.deliveryMethod,
      paymentMethod: orderData.paymentMethod,
      promoCode: orderData.promoCode,
      customerName: orderData.customerName,
      customerPhone: orderData.customerPhone,
      city: orderData.city,
      state: orderData.state,
      formattedAddress: orderData.formattedAddress,
      placeId: orderData.placeId,
      latitude: orderData.latitude,
      longitude: orderData.longitude,
    });

    if (!liveOrder) {
      throw new Error('Order could not be created on the server. Please try again.');
    }

    const newOrder: Order = {
      id: liveOrder.orderId || liveOrder.orderNumber || liveOrder._id,
      mongoId: liveOrder._id,
      date: dateStr,
      items: orderData.items,
      subtotal: Math.round((liveOrder.subtotalKobo ?? orderData.subtotal * 100) / 100),
      deliveryFee: Math.round((liveOrder.shippingFeeKobo ?? orderData.deliveryFee * 100) / 100),
      discount: Math.round((liveOrder.discountKobo ?? orderData.discount * 100) / 100),
      total: Math.round((liveOrder.totalKobo ?? orderData.total * 100) / 100),
      status: liveOrder.orderStatus || 'Pending',
      deliveryAddress: orderData.deliveryAddress,
      paymentMethod: liveOrder.paymentMethod || orderData.paymentMethod,
      paymentStatus: liveOrder.paymentStatus || 'Pending',
      paymentReference: liveOrder.paymentReference,
      trackingNumber: liveOrder.trackingNumber || `TRK-${liveOrder.orderNumber || Date.now()}`,
      estimatedDelivery: 'Estimated 2-3 business days',
    };

    setOrders((prev) => {
      const updated = [newOrder, ...prev];
      AsyncStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });

    return newOrder;
  };

  const cancelOrder = async (orderId: string, reason?: string): Promise<boolean> => {
    try {
      await cancelCustomerOrderAPI(orderId, reason);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId || o.mongoId === orderId ? { ...o, status: 'Cancelled' as const } : o))
      );
      return true;
    } catch {
      return false;
    }
  };

  const getOrderById = (id: string) => {
    return orders.find((o) => o.id === id || o.mongoId === id);
  };

  return (
    <OrdersContext.Provider
      value={{
        orders,
        placeOrder,
        getOrderById,
        cancelOrder,
        refreshOrders,
        isLoading,
      }}
    >
      {children}
    </OrdersContext.Provider>
  );
};

export const useOrders = () => {
  const context = useContext(OrdersContext);
  if (!context) {
    throw new Error('useOrders must be used within an OrdersProvider');
  }
  return context;
};
