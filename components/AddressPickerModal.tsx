import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  Alert,
  Keyboard,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import Colors from '../constants/colors';
import { CustomButton } from './CustomButton';
import {
  PlacePrediction,
  createSessionToken,
  searchAddressAutocomplete,
  getPlaceDetails,
  reverseGeocodeCoordinates,
} from '../services/googleMaps';

export interface PickedAddressPayload {
  title: string;
  street: string;
  city: string;
  state: string;
  formattedAddress: string;
  placeId?: string;
  latitude: number;
  longitude: number;
  isDefault?: boolean;
}

interface AddressPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (address: PickedAddressPayload) => Promise<void> | void;
  initialCoordinate?: { latitude: number; longitude: number };
  initialTitle?: string;
  submitLabel?: string;
}

// Default center: Lagos, Nigeria (Victoria Island / Lekki corridor)
const DEFAULT_REGION: Region = {
  latitude: 6.4541,
  longitude: 3.3947,
  latitudeDelta: 0.04,
  longitudeDelta: 0.04,
};

const LABEL_OPTIONS = ['Home', 'Office', 'Other'] as const;

export const AddressPickerModal: React.FC<AddressPickerModalProps> = ({
  visible,
  onClose,
  onConfirm,
  initialCoordinate,
  initialTitle = 'Home',
  submitLabel = 'Confirm Delivery Address',
}) => {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView | null>(null);
  const sessionTokenRef = useRef<string>(createSessionToken());

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [searchSource, setSearchSource] = useState<'google' | 'osm'>('google');
  const [searching, setSearching] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [resolvingPin, setResolvingPin] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const [coordinate, setCoordinate] = useState<{ latitude: number; longitude: number }>(
    initialCoordinate || {
      latitude: DEFAULT_REGION.latitude,
      longitude: DEFAULT_REGION.longitude,
    }
  );
  const [hasPinned, setHasPinned] = useState<boolean>(Boolean(initialCoordinate));

  const [title, setTitle] = useState<string>(initialTitle);
  const [street, setStreet] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [stateName, setStateName] = useState<string>('');
  const [formattedAddress, setFormattedAddress] = useState<string>('');
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);

  // Reset session token & coordinate when modal opens
  useEffect(() => {
    if (visible) {
      sessionTokenRef.current = createSessionToken();
      if (initialCoordinate) {
        setCoordinate(initialCoordinate);
        setHasPinned(true);
      }
      setTitle(initialTitle || 'Home');
    } else {
      setPredictions([]);
      setSearchQuery('');
    }
  }, [visible, initialCoordinate, initialTitle]);

  // Debounced Google Places Autocomplete search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setPredictions([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await searchAddressAutocomplete(q, sessionTokenRef.current, 'ng');
        if (!cancelled) {
          setPredictions(result.predictions);
          setSearchSource(result.source);
        }
      } catch {
        if (!cancelled) setPredictions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const animateMapTo = (latitude: number, longitude: number) => {
    const nextRegion: Region = {
      latitude,
      longitude,
      latitudeDelta: 0.008,
      longitudeDelta: 0.008,
    };
    if (mapRef.current) {
      mapRef.current.animateToRegion(nextRegion, 450);
    }
  };

  const applyResolvedCoordinates = async (latitude: number, longitude: number) => {
    setCoordinate({ latitude, longitude });
    setHasPinned(true);
    setResolvingPin(true);
    try {
      const resolved = await reverseGeocodeCoordinates(latitude, longitude);
      setStreet(resolved.street);
      setCity(resolved.city);
      setStateName(resolved.state);
      setFormattedAddress(resolved.formattedAddress);
      setPlaceId(resolved.placeId);
    } finally {
      setResolvingPin(false);
    }
  };

  const handleSelectPrediction = async (prediction: PlacePrediction) => {
    Keyboard.dismiss();
    setPredictions([]);
    setSearchQuery(prediction.mainText);
    setResolvingPin(true);

    try {
      const details = await getPlaceDetails(prediction, sessionTokenRef.current);
      // Start a fresh Google billing session token after completing a place selection
      sessionTokenRef.current = createSessionToken();

      if (details) {
        setCoordinate({ latitude: details.latitude, longitude: details.longitude });
        setHasPinned(true);
        setStreet(details.street);
        setCity(details.city);
        setStateName(details.state);
        setFormattedAddress(details.formattedAddress);
        setPlaceId(details.placeId);
        animateMapTo(details.latitude, details.longitude);
      } else {
        Alert.alert(
          'Location Unavailable',
          'Unable to load coordinates for that place. Please tap your location on the map.'
        );
      }
    } finally {
      setResolvingPin(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    Keyboard.dismiss();
    setPredictions([]);
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Permission Needed',
          'Please enable location access in your device settings so ShopEasy can detect your delivery address.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;
      animateMapTo(latitude, longitude);
      await applyResolvedCoordinates(latitude, longitude);
    } catch {
      Alert.alert(
        'Location Error',
        'Could not fetch your current GPS location. Please search your address or tap on the map.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleConfirm = async () => {
    if (!street.trim()) {
      Alert.alert(
        'Address Required',
        'Please search for your address, tap the map, or enter your street address.'
      );
      return;
    }

    const finalCity = city.trim() || 'Lagos';
    const finalState = stateName.trim() || 'Lagos State';
    const finalFormatted =
      formattedAddress.trim() || `${street.trim()}, ${finalCity}, ${finalState}`;

    setSaving(true);
    try {
      await onConfirm({
        title: title.trim() || 'Home',
        street: street.trim(),
        city: finalCity,
        state: finalState,
        formattedAddress: finalFormatted,
        placeId,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        isDefault: true,
      });
      onClose();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to save address. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Top Bar */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="arrow-back" size={22} color={Colors.primaryText} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Select Delivery Address</Text>
              <Text style={styles.headerSubtitle}>
                Search with Google Autocomplete or drop a pin
              </Text>
            </View>
          </View>

          {/* Search Autocomplete Bar */}
          <View style={styles.searchWrapper}>
            <View style={styles.searchInputContainer}>
              <Ionicons name="search" size={18} color={Colors.primary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search street, estate, landmark, city..."
                placeholderTextColor={Colors.mutedText}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                autoCorrect={false}
              />
              {searching ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : searchQuery.length > 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    setSearchQuery('');
                    setPredictions([]);
                  }}
                >
                  <Ionicons name="close-circle" size={18} color={Colors.mutedText} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Floating Autocomplete Predictions Dropdown */}
            {predictions.length > 0 && (
              <View style={styles.predictionsCard}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={styles.predictionsScroll}
                >
                  {predictions.map((item, idx) => (
                    <TouchableOpacity
                      key={item.placeId || `pred-${idx}`}
                      style={[
                        styles.predictionRow,
                        idx < predictions.length - 1 && styles.predictionDivider,
                      ]}
                      activeOpacity={0.75}
                      onPress={() => handleSelectPrediction(item)}
                    >
                      <View style={styles.predictionIcon}>
                        <Ionicons name="location" size={16} color={Colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.predictionMain} numberOfLines={1}>
                          {item.mainText}
                        </Text>
                        {Boolean(item.secondaryText) && (
                          <Text style={styles.predictionSecondary} numberOfLines={1}>
                            {item.secondaryText}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))}
                  <View style={styles.poweredByRow}>
                    <Ionicons name="map-outline" size={12} color={Colors.mutedText} />
                    <Text style={styles.poweredByText}>
                      {searchSource === 'google'
                        ? 'Powered by Google Places'
                        : 'Address search suggestions'}
                    </Text>
                  </View>
                </ScrollView>
              </View>
            )}
          </View>

          {/* Interactive Google Map */}
          <View style={styles.mapContainer}>
            {Platform.OS === 'web' ? (
              <View style={styles.webMapFallback}>
                <Ionicons name="map" size={40} color={Colors.primary} />
                <Text style={styles.webMapTitle}>Interactive Map (Mobile Device)</Text>
                <Text style={styles.webMapSub}>
                  {hasPinned
                    ? `Pinned at ${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)}`
                    : 'Use the Google Address search bar above to pick your exact location.'}
                </Text>
              </View>
            ) : (
              <MapView
                ref={mapRef}
                style={styles.map}
                provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
                initialRegion={{
                  latitude: coordinate.latitude,
                  longitude: coordinate.longitude,
                  latitudeDelta: hasPinned ? 0.008 : DEFAULT_REGION.latitudeDelta,
                  longitudeDelta: hasPinned ? 0.008 : DEFAULT_REGION.longitudeDelta,
                }}
                showsUserLocation
                showsMyLocationButton={false}
                onPress={(e) => {
                  const { latitude, longitude } = e.nativeEvent.coordinate;
                  applyResolvedCoordinates(latitude, longitude);
                }}
              >
                <Marker
                  coordinate={coordinate}
                  draggable
                  pinColor={Colors.primary}
                  title={title || 'Delivery Pin'}
                  description={street || 'Drag pin to your exact gate or building'}
                  onDragEnd={(e) => {
                    const { latitude, longitude } = e.nativeEvent.coordinate;
                    applyResolvedCoordinates(latitude, longitude);
                  }}
                />
              </MapView>
            )}

            {/* Floating Map Hint Pill */}
            <View style={styles.mapHintPill}>
              {resolvingPin ? (
                <>
                  <ActivityIndicator size="small" color={Colors.primary} />
                  <Text style={styles.mapHintText}>Finding address for pin...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="pin" size={14} color={Colors.primary} />
                  <Text style={styles.mapHintText}>
                    Tap map or drag pin to set exact delivery spot
                  </Text>
                </>
              )}
            </View>

            {/* Floating GPS Current Location Button */}
            <TouchableOpacity
              style={styles.gpsButton}
              activeOpacity={0.85}
              onPress={handleUseCurrentLocation}
              disabled={locating}
            >
              {locating ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Ionicons name="locate" size={22} color={Colors.primary} />
              )}
            </TouchableOpacity>
          </View>

          {/* Bottom Address Confirmation Sheet */}
          <ScrollView
            style={styles.bottomSheet}
            contentContainerStyle={[
              styles.bottomSheetContent,
              { paddingBottom: Math.max(insets.bottom, 20) + 12 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Address Type Chips + GPS Verified Badge */}
            <View style={styles.labelHeaderRow}>
              <View style={styles.labelChipsRow}>
                {LABEL_OPTIONS.map((opt) => {
                  const active = title === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      onPress={() => setTitle(opt)}
                      style={[styles.labelChip, active && styles.labelChipActive]}
                    >
                      <Ionicons
                        name={
                          opt === 'Home'
                            ? 'home-outline'
                            : opt === 'Office'
                            ? 'briefcase-outline'
                            : 'location-outline'
                        }
                        size={13}
                        color={active ? Colors.white : Colors.primary}
                      />
                      <Text style={[styles.labelChipText, active && styles.labelChipTextActive]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {hasPinned && (
                <View style={styles.gpsBadge}>
                  <Ionicons name="checkmark-circle" size={13} color={Colors.success} />
                  <Text style={styles.gpsBadgeText}>Map Pinned</Text>
                </View>
              )}
            </View>

            {/* Street / Landmark Input */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Street Address & Landmark / Apt</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="e.g. 14 Admiralty Way, Lekki Phase 1 (Flat 2B)"
                placeholderTextColor={Colors.mutedText}
                value={street}
                onChangeText={setStreet}
              />
            </View>

            {/* City & State Side-by-Side */}
            <View style={styles.twoColRow}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.fieldLabel}>City</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. Lagos"
                  placeholderTextColor={Colors.mutedText}
                  value={city}
                  onChangeText={setCity}
                />
              </View>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.fieldLabel}>State</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. Lagos State"
                  placeholderTextColor={Colors.mutedText}
                  value={stateName}
                  onChangeText={setStateName}
                />
              </View>
            </View>

            {hasPinned && (
              <Text style={styles.coordsText}>
                GPS: {coordinate.latitude.toFixed(5)}, {coordinate.longitude.toFixed(5)}
              </Text>
            )}

            <CustomButton
              title={saving ? 'Saving Address...' : submitLabel}
              onPress={handleConfirm}
              disabled={saving || resolvingPin}
              icon={<Ionicons name="checkmark-circle-outline" size={18} color={Colors.white} />}
              iconPosition="left"
              style={styles.confirmBtn}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  flexOne: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    backgroundColor: Colors.white,
    gap: 12,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.inputBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  headerSubtitle: {
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 1,
  },
  searchWrapper: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Colors.white,
    zIndex: 20,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBackground,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.primaryText,
    fontWeight: '500',
  },
  predictionsCard: {
    position: 'absolute',
    top: 62,
    left: 16,
    right: 16,
    backgroundColor: Colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 10,
    maxHeight: 240,
    zIndex: 30,
    overflow: 'hidden',
  },
  predictionsScroll: {
    maxHeight: 240,
  },
  predictionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  predictionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  predictionIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.lightPurple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  predictionMain: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primaryText,
  },
  predictionSecondary: {
    fontSize: 12,
    color: Colors.secondaryText,
    marginTop: 1,
  },
  poweredByRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: Colors.background,
    gap: 5,
  },
  poweredByText: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.mutedText,
  },
  mapContainer: {
    flex: 1,
    minHeight: 230,
    position: 'relative',
    backgroundColor: '#EAECEF',
  },
  map: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  webMapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  webMapTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.primaryText,
  },
  webMapSub: {
    fontSize: 13,
    color: Colors.secondaryText,
    textAlign: 'center',
  },
  mapHintPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  mapHintText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primaryText,
  },
  gpsButton: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 5,
  },
  bottomSheet: {
    maxHeight: 310,
    backgroundColor: Colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  bottomSheetContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
  },
  labelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  labelChipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  labelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: Colors.lightPurple,
  },
  labelChipActive: {
    backgroundColor: Colors.primary,
  },
  labelChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  labelChipTextActive: {
    color: Colors.white,
  },
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F8F0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  gpsBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.success,
  },
  fieldGroup: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.secondaryText,
    marginBottom: 5,
  },
  fieldInput: {
    backgroundColor: Colors.inputBackground,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    color: Colors.primaryText,
    fontWeight: '500',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  coordsText: {
    fontSize: 11,
    color: Colors.mutedText,
    marginBottom: 8,
  },
  confirmBtn: {
    marginTop: 4,
    borderRadius: 16,
    height: 50,
  },
});
