import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/colors';
import { Header } from '../../components/Header';
import { CustomButton } from '../../components/CustomButton';
import { AddressPickerModal, PickedAddressPayload } from '../../components/AddressPickerModal';
import { useCart } from '../../context/CartContext';
import { useOrders } from '../../context/OrdersContext';
import { useAuth } from '../../context/AuthContext';
import { Address } from '../../types';
import { formatNaira } from '../../utils/currency';
import {
  fetchPaystackConfigAPI,
  initializePaystackPaymentAPI,
  verifyPaystackPaymentAPI,
} from '../../services/api';

WebBrowser.maybeCompleteAuthSession();

type DeliveryMethod = 'standard' | 'express';
type PaymentMethod = 'paystack' | 'bank_transfer' | 'cod';

interface PendingPaystackSession {
  orderId: string;
  mongoId: string;
  total: number;
  reference: string;
  authorizationUrl: string;
}

export default function CheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, addAddress } = useAuth();
  const { cart, subtotal, discountAmount, appliedPromo, clearCart } = useCart();
  const { placeOrder, refreshOrders } = useOrders();

  const savedAddresses = user?.addresses || [];
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [addressPickerVisible, setAddressPickerVisible] = useState<boolean>(false);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('standard');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paystack');
  const [placingOrder, setPlacingOrder] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [paystackMode, setPaystackMode] = useState<'live' | 'test' | 'unconfigured' | null>(null);
  const [pendingSession, setPendingSession] = useState<PendingPaystackSession | null>(null);

  useEffect(() => {
    fetchPaystackConfigAPI().then((cfg) => {
      if (cfg) {
        setPaystackMode(cfg.mode);
      }
    });
  }, []);

  const deliveryFee = deliveryMethod === 'standard' ? (subtotal >= 80000 ? 0 : 2500) : 5000;
  const finalTotal = Math.max(0, subtotal - discountAmount + deliveryFee);

  const activeAddress: Address | null = useMemo(() => {
    if (savedAddresses.length === 0) return null;
    if (selectedAddressId) {
      const found = savedAddresses.find((a) => a.id === selectedAddressId);
      if (found) return found;
    }
    return savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
  }, [savedAddresses, selectedAddressId]);

  const handleConfirmPickedAddress = async (picked: PickedAddressPayload) => {
    const saved = await addAddress({
      title: picked.title,
      street: picked.street,
      city: picked.city,
      state: picked.state,
      formattedAddress: picked.formattedAddress,
      placeId: picked.placeId,
      latitude: picked.latitude,
      longitude: picked.longitude,
      isDefault: true,
    });
    if (saved) {
      setSelectedAddressId(saved.id);
    }
  };

  const launchAndVerifyPaystack = async (session: PendingPaystackSession) => {
    const appRedirectUrl = Linking.createURL('/checkout/success');
    setStatusMessage('Opening secure Paystack checkout...');

    const browserResult = await WebBrowser.openAuthSessionAsync(
      session.authorizationUrl,
      appRedirectUrl
    );

    // Extract reference from redirect URL if Paystack appended it, else use initialized reference
    let verifyRef = session.reference;
    if (browserResult.type === 'success' && browserResult.url) {
      const parsed = Linking.parse(browserResult.url);
      const urlRef = parsed.queryParams?.reference || parsed.queryParams?.trxref;
      if (typeof urlRef === 'string' && urlRef.trim()) {
        verifyRef = urlRef.trim();
      }
    }

    setStatusMessage('Verifying payment with Paystack...');
    const verification = await verifyPaystackPaymentAPI(verifyRef);

    if (verification.paid) {
      setPendingSession(null);
      clearCart();
      await refreshOrders();

      router.replace({
        pathname: '/checkout/success',
        params: {
          orderId: session.orderId,
          total: `${verification.data?.amountNaira || session.total}`,
          reference: verifyRef,
          paymentMethod: 'Paystack',
          paymentStatus: 'Paid',
          channel: verification.data?.channel || 'card',
        },
      });
      return true;
    }

    // Payment was closed or not completed yet — allow customer to retry or verify again
    setPendingSession(session);
    Alert.alert(
      'Payment Not Completed',
      verification.message ||
        'We have not received payment confirmation from Paystack yet. You can resume payment or tap "Verify Payment" if you already paid.',
      [
        {
          text: 'Resume Payment',
          onPress: () => {
            setPlacingOrder(true);
            launchAndVerifyPaystack(session)
              .catch((err: any) => Alert.alert('Payment Error', err?.message || 'Unable to verify payment.'))
              .finally(() => {
                setPlacingOrder(false);
                setStatusMessage('');
              });
          },
        },
        {
          text: 'Later',
          style: 'cancel',
        },
      ]
    );
    return false;
  };

  const handleVerifyPending = async () => {
    if (!pendingSession) return;
    setPlacingOrder(true);
    setStatusMessage('Checking payment status with Paystack...');
    try {
      const verification = await verifyPaystackPaymentAPI(pendingSession.reference);
      if (verification.paid) {
        const current = pendingSession;
        setPendingSession(null);
        clearCart();
        await refreshOrders();
        router.replace({
          pathname: '/checkout/success',
          params: {
            orderId: current.orderId,
            total: `${verification.data?.amountNaira || current.total}`,
            reference: current.reference,
            paymentMethod: 'Paystack',
            paymentStatus: 'Paid',
            channel: verification.data?.channel || 'card',
          },
        });
      } else {
        Alert.alert(
          'Still Pending',
          verification.message || 'Payment is still pending on Paystack. Tap Resume Paystack Checkout to complete it.'
        );
      }
    } catch (err: any) {
      Alert.alert('Verification Error', err?.message || 'Unable to verify payment right now.');
    } finally {
      setPlacingOrder(false);
      setStatusMessage('');
    }
  };

  const handlePlaceOrder = async () => {
    // If we already initialized a pending Paystack session for this checkout, resume it cleanly
    if (paymentMethod === 'paystack' && pendingSession) {
      setPlacingOrder(true);
      try {
        await launchAndVerifyPaystack(pendingSession);
      } catch (err: any) {
        Alert.alert('Paystack Error', err?.message || 'Unable to open Paystack checkout.');
      } finally {
        setPlacingOrder(false);
        setStatusMessage('');
      }
      return;
    }

    const checkoutItems = cart.filter((item) => item.selected !== false);
    if (checkoutItems.length === 0) {
      Alert.alert('No Items Selected', 'Please select at least one item from your cart before proceeding.');
      return;
    }

    if (!user?.email) {
      Alert.alert('Sign In Required', 'Please log in to your ShopEasy customer account to place an order.');
      router.push('/(auth)/login');
      return;
    }

    if (!activeAddress || !activeAddress.street?.trim()) {
      Alert.alert(
        'Delivery Address Required',
        'Please select your delivery address on the map before placing your order.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Select on Map', onPress: () => setAddressPickerVisible(true) },
        ]
      );
      return;
    }

    setPlacingOrder(true);
    setStatusMessage('Creating your order...');

    try {
      const orderItems = checkoutItems.map((item) => ({
        productId: item.product.id,
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
        image: item.product.image,
        selectedColor: item.selectedColor,
        selectedSize: item.selectedSize,
      }));

      const paymentLabel =
        paymentMethod === 'paystack'
          ? 'Paystack'
          : paymentMethod === 'bank_transfer'
          ? 'Direct Bank Transfer'
          : 'Cash on Delivery';

      const placedOrder = await placeOrder({
        items: orderItems,
        subtotal,
        deliveryFee,
        discount: discountAmount,
        total: finalTotal,
        status: 'Pending',
        deliveryAddress:
          activeAddress.formattedAddress ||
          `${activeAddress.street}, ${activeAddress.city}, ${activeAddress.state}`,
        formattedAddress: activeAddress.formattedAddress,
        placeId: activeAddress.placeId,
        latitude: activeAddress.latitude,
        longitude: activeAddress.longitude,
        deliveryMethod,
        paymentMethod: paymentLabel,
        promoCode: appliedPromo || undefined,
        customerName: user.name,
        customerPhone: user.phone,
        city: activeAddress.city,
        state: activeAddress.state,
      });

      if (paymentMethod === 'paystack') {
        setStatusMessage('Initializing Paystack checkout...');
        const appRedirectUrl = Linking.createURL('/checkout/success');
        const paystackInit = await initializePaystackPaymentAPI(
          placedOrder.mongoId || placedOrder.id,
          appRedirectUrl
        );

        const session: PendingPaystackSession = {
          orderId: placedOrder.id,
          mongoId: placedOrder.mongoId || placedOrder.id,
          total: placedOrder.total,
          reference: paystackInit.reference,
          authorizationUrl: paystackInit.authorizationUrl,
        };

        await launchAndVerifyPaystack(session);
        return;
      }

      // Non-Paystack methods (Direct Bank Transfer / Cash on Delivery)
      clearCart();
      await refreshOrders();

      router.replace({
        pathname: '/checkout/success',
        params: {
          orderId: placedOrder.id,
          total: `${placedOrder.total}`,
          paymentMethod: paymentLabel,
          paymentStatus: 'Pending',
        },
      });
    } catch (err: any) {
      Alert.alert(
        'Checkout Error',
        err?.message || 'Unable to complete checkout. Please check your connection and try again.'
      );
    } finally {
      setPlacingOrder(false);
      setStatusMessage('');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <Header title="Checkout" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Pending Paystack Payment Recovery Banner */}
        {pendingSession && (
          <View style={styles.pendingBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Ionicons name="time-outline" size={20} color={Colors.primary} />
              <Text style={styles.pendingBannerTitle}>
                Pending Payment for #{pendingSession.orderId}
              </Text>
            </View>
            <Text style={styles.pendingBannerSub}>
              Ref: {pendingSession.reference}. Complete your Paystack payment or tap Verify if you already paid.
            </Text>
            <View style={styles.pendingBannerActions}>
              <TouchableOpacity
                style={styles.pendingPrimaryBtn}
                onPress={handlePlaceOrder}
                disabled={placingOrder}
              >
                <Text style={styles.pendingPrimaryText}>Resume Paystack</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.pendingSecondaryBtn}
                onPress={handleVerifyPending}
                disabled={placingOrder}
              >
                <Text style={styles.pendingSecondaryText}>Verify Payment</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Delivery Address Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="location-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>Delivery Address</Text>
            </View>
            <TouchableOpacity
              onPress={() => setAddressPickerVisible(true)}
              style={styles.mapPickTrigger}
            >
              <Ionicons name="map-outline" size={14} color={Colors.primary} />
              <Text style={styles.changeLink}>
                {activeAddress ? 'Pick on Map' : 'Add Address'}
              </Text>
            </TouchableOpacity>
          </View>

          {activeAddress ? (
            <View style={styles.addressBox}>
              <View style={styles.addressTop}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.addressTag}>{activeAddress.title}</Text>
                  {typeof activeAddress.latitude === 'number' &&
                    typeof activeAddress.longitude === 'number' && (
                      <View style={styles.gpsPinnedPill}>
                        <Ionicons name="checkmark-circle" size={12} color={Colors.success} />
                        <Text style={styles.gpsPinnedText}>GPS Pinned</Text>
                      </View>
                    )}
                </View>
                <Text style={styles.contactName}>{user?.name || 'Customer'}</Text>
              </View>

              <Text style={styles.addressStreet}>{activeAddress.street}</Text>
              <Text style={styles.addressCity}>
                {activeAddress.city}, {activeAddress.state}
              </Text>
              {Boolean(user?.phone) && (
                <Text style={styles.addressPhone}>Phone: {user?.phone}</Text>
              )}

              {/* Mini Google Map Preview when GPS coordinates exist */}
              {Platform.OS !== 'web' &&
                typeof activeAddress.latitude === 'number' &&
                typeof activeAddress.longitude === 'number' && (
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => setAddressPickerVisible(true)}
                    style={styles.miniMapWrapper}
                  >
                    <MapView
                      style={styles.miniMap}
                      provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
                      region={{
                        latitude: activeAddress.latitude,
                        longitude: activeAddress.longitude,
                        latitudeDelta: 0.005,
                        longitudeDelta: 0.005,
                      }}
                      scrollEnabled={false}
                      zoomEnabled={false}
                      rotateEnabled={false}
                      pitchEnabled={false}
                      pointerEvents="none"
                    >
                      <Marker
                        coordinate={{
                          latitude: activeAddress.latitude,
                          longitude: activeAddress.longitude,
                        }}
                        pinColor={Colors.primary}
                      />
                    </MapView>
                  </TouchableOpacity>
                )}

              {/* Quick Switcher if customer has multiple saved addresses */}
              {savedAddresses.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.savedSwitcherRow}
                >
                  {savedAddresses.map((addr) => {
                    const isSelected = addr.id === activeAddress.id;
                    return (
                      <TouchableOpacity
                        key={addr.id}
                        onPress={() => setSelectedAddressId(addr.id)}
                        style={[
                          styles.savedAddressPill,
                          isSelected && styles.savedAddressPillActive,
                        ]}
                      >
                        <Ionicons
                          name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                          size={13}
                          color={isSelected ? Colors.white : Colors.primary}
                        />
                        <Text
                          style={[
                            styles.savedAddressPillText,
                            isSelected && styles.savedAddressPillTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {addr.title}: {addr.street}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setAddressPickerVisible(true)}
              style={styles.emptyAddressCard}
            >
              <View style={styles.emptyAddressIcon}>
                <Ionicons name="map" size={24} color={Colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.emptyAddressTitle}>Select Delivery Address</Text>
                <Text style={styles.emptyAddressSub}>
                  Search with Google Autocomplete or drop a pin on Google Maps
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={Colors.primary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Delivery Method */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="car-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>Delivery Method</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setDeliveryMethod('standard')}
            style={[
              styles.methodOption,
              deliveryMethod === 'standard' && styles.methodOptionActive,
            ]}
          >
            <View style={styles.methodRadio}>
              {deliveryMethod === 'standard' && <View style={styles.methodRadioInner} />}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.methodTitle}>Standard Delivery</Text>
              <Text style={styles.methodSubtitle}>Estimated 2-3 business days</Text>
            </View>
            <Text style={styles.methodPrice}>
              {subtotal >= 80000 ? 'FREE' : '₦2,500'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setDeliveryMethod('express')}
            style={[
              styles.methodOption,
              deliveryMethod === 'express' && styles.methodOptionActive,
            ]}
          >
            <View style={styles.methodRadio}>
              {deliveryMethod === 'express' && <View style={styles.methodRadioInner} />}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.methodTitle}>Express Same-Day Delivery</Text>
              <Text style={styles.methodSubtitle}>Delivered within 6 hours in Lagos</Text>
            </View>
            <Text style={styles.methodPrice}>₦5,000</Text>
          </TouchableOpacity>
        </View>

        {/* Ordered Items Preview */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="bag-check-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>
                Order Items ({cart.filter((i) => i.selected !== false).length})
              </Text>
            </View>
          </View>

          <View style={styles.itemsPreviewRow}>
            {cart
              .filter((i) => i.selected !== false)
              .map((item) => (
                <View key={item.product.id} style={styles.itemThumbWrapper}>
                  <Image source={{ uri: item.product.image }} style={styles.itemThumb} />
                  <View style={styles.qtyBadge}>
                    <Text style={styles.qtyBadgeText}>{item.quantity}</Text>
                  </View>
                </View>
              ))}
          </View>
        </View>

        {/* Payment Method Selector */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="wallet-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>Payment Method</Text>
            </View>
            {paystackMode && paystackMode !== 'unconfigured' && (
              <View style={styles.secureTag}>
                <Ionicons name="shield-checkmark" size={12} color={Colors.success} />
                <Text style={styles.secureTagText}>
                  {paystackMode === 'live' ? 'Paystack Live' : 'Paystack Test'}
                </Text>
              </View>
            )}
          </View>

          {/* Paystack Option */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setPaymentMethod('paystack')}
            style={[
              styles.methodOption,
              paymentMethod === 'paystack' && styles.methodOptionActive,
            ]}
          >
            <View style={styles.methodRadio}>
              {paymentMethod === 'paystack' && <View style={styles.methodRadioInner} />}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.methodTitle}>Pay with Paystack</Text>
                <View style={styles.paystackPill}>
                  <Text style={styles.paystackPillText}>RECOMMENDED</Text>
                </View>
              </View>
              <Text style={styles.methodSubtitle}>Card, Bank Transfer, USSD, Apple Pay</Text>
            </View>
            <Ionicons name="card" size={22} color={Colors.primary} />
          </TouchableOpacity>

          {/* Bank Transfer */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setPaymentMethod('bank_transfer')}
            style={[
              styles.methodOption,
              paymentMethod === 'bank_transfer' && styles.methodOptionActive,
            ]}
          >
            <View style={styles.methodRadio}>
              {paymentMethod === 'bank_transfer' && <View style={styles.methodRadioInner} />}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.methodTitle}>Direct Bank Transfer</Text>
              <Text style={styles.methodSubtitle}>Transfer via Nigerian bank apps</Text>
            </View>
            <Ionicons name="business-outline" size={20} color={Colors.secondaryText} />
          </TouchableOpacity>

          {/* Cash on Delivery */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setPaymentMethod('cod')}
            style={[
              styles.methodOption,
              paymentMethod === 'cod' && styles.methodOptionActive,
            ]}
          >
            <View style={styles.methodRadio}>
              {paymentMethod === 'cod' && <View style={styles.methodRadioInner} />}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.methodTitle}>Cash on Delivery</Text>
              <Text style={styles.methodSubtitle}>Pay upon receiving package</Text>
            </View>
            <Ionicons name="cash-outline" size={20} color={Colors.secondaryText} />
          </TouchableOpacity>
        </View>

        {/* Order Summary */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Summary</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>{formatNaira(subtotal)}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Delivery Fee</Text>
            <Text
              style={[
                styles.summaryValue,
                deliveryFee === 0 && { color: Colors.success, fontWeight: '700' },
              ]}
            >
              {deliveryFee === 0 ? 'FREE' : formatNaira(deliveryFee)}
            </Text>
          </View>

          {discountAmount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: Colors.success }]}>Discount</Text>
              <Text style={[styles.summaryValue, { color: Colors.success, fontWeight: '700' }]}>
                -{formatNaira(discountAmount)}
              </Text>
            </View>
          )}

          <View style={styles.summaryDivider} />

          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>Total Payable</Text>
            <Text style={styles.totalValue}>{formatNaira(finalTotal)}</Text>
          </View>
        </View>
      </ScrollView>

      {/* Processing Status Bar */}
      {Boolean(statusMessage) && (
        <View style={styles.statusToast}>
          <ActivityIndicator size="small" color={Colors.primary} />
          <Text style={styles.statusToastText}>{statusMessage}</Text>
        </View>
      )}

      {/* Place Order Bar */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, 14) + 6 },
        ]}
      >
        <View style={styles.bottomPriceCol}>
          <Text style={styles.bottomPriceLabel}>Total Amount</Text>
          <Text style={styles.bottomPriceValue}>{formatNaira(finalTotal)}</Text>
        </View>

        <CustomButton
          title={
            paymentMethod === 'paystack'
              ? pendingSession
                ? 'Resume Paystack'
                : 'Pay with Paystack'
              : 'Place Order'
          }
          onPress={handlePlaceOrder}
          loading={placingOrder}
          icon={
            <Ionicons
              name={paymentMethod === 'paystack' ? 'lock-closed' : 'checkmark-circle'}
              size={18}
              color={Colors.white}
            />
          }
          style={styles.placeOrderButton}
        />
      </View>

      <AddressPickerModal
        visible={addressPickerVisible}
        onClose={() => setAddressPickerVisible(false)}
        onConfirm={handleConfirmPickedAddress}
        initialCoordinate={
          activeAddress &&
          typeof activeAddress.latitude === 'number' &&
          typeof activeAddress.longitude === 'number'
            ? { latitude: activeAddress.latitude, longitude: activeAddress.longitude }
            : undefined
        }
        submitLabel="Use This Delivery Address"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 14,
  },
  pendingBanner: {
    backgroundColor: Colors.lightPurple,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  pendingBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  pendingBannerSub: {
    fontSize: 12,
    color: Colors.secondaryText,
    lineHeight: 18,
    marginBottom: 12,
  },
  pendingBannerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  pendingPrimaryBtn: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  pendingPrimaryText: {
    color: Colors.white,
    fontWeight: '700',
    fontSize: 12,
  },
  pendingSecondaryBtn: {
    flex: 1,
    backgroundColor: Colors.white,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  pendingSecondaryText: {
    color: Colors.primary,
    fontWeight: '700',
    fontSize: 12,
  },
  sectionCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.shadowColor,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  changeLink: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  mapPickTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.lightPurple,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  gpsPinnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#E8F8F0',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gpsPinnedText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.success,
  },
  miniMapWrapper: {
    marginTop: 10,
    height: 112,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  miniMap: {
    width: '100%',
    height: '100%',
  },
  savedSwitcherRow: {
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  savedAddressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 210,
  },
  savedAddressPillActive: {
    backgroundColor: Colors.primary,
  },
  savedAddressPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  savedAddressPillTextActive: {
    color: Colors.white,
  },
  emptyAddressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.lightPurple,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 14,
  },
  emptyAddressIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAddressTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  emptyAddressSub: {
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  secureTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.successLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  secureTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.success,
  },
  addressBox: {
    backgroundColor: Colors.inputBackground,
    borderRadius: 14,
    padding: 12,
  },
  addressTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  addressTag: {
    backgroundColor: Colors.lightPurple,
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  contactName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primaryText,
  },
  addressStreet: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primaryText,
    marginBottom: 2,
  },
  addressCity: {
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: 4,
  },
  addressPhone: {
    fontSize: 12,
    color: Colors.secondaryText,
  },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
    marginBottom: 8,
    backgroundColor: Colors.white,
  },
  methodOptionActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.subtlePurple,
  },
  methodRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodRadioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.primary,
  },
  methodTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primaryText,
  },
  methodSubtitle: {
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 2,
  },
  methodPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  paystackPill: {
    backgroundColor: '#FFEAA7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  paystackPillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#D68910',
  },
  itemsPreviewRow: {
    flexDirection: 'row',
    gap: 12,
    flexWrap: 'wrap',
  },
  itemThumbWrapper: {
    position: 'relative',
  },
  itemThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#F5F5FA',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  qtyBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: Colors.primary,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  qtyBadgeText: {
    color: Colors.white,
    fontSize: 10,
    fontWeight: '800',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  summaryLabel: {
    fontSize: 14,
    color: Colors.secondaryText,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primaryText,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Colors.divider,
    marginVertical: 12,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '900',
    color: Colors.primary,
  },
  statusToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.lightPurple,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  statusToastText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 8,
  },
  bottomPriceCol: {
    marginRight: 14,
  },
  bottomPriceLabel: {
    fontSize: 11,
    color: Colors.secondaryText,
    fontWeight: '600',
  },
  bottomPriceValue: {
    fontSize: 18,
    fontWeight: '900',
    color: Colors.primary,
  },
  placeOrderButton: {
    flex: 1,
    borderRadius: 16,
  },
});
