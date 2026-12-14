import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/colors';
import { Header } from '../../components/Header';
import { CustomButton } from '../../components/CustomButton';
import { AddressPickerModal, PickedAddressPayload } from '../../components/AddressPickerModal';
import { useAuth } from '../../context/AuthContext';

export default function AddressesScreen() {
  const { user, addAddress, setDefaultAddress, deleteAddress } = useAuth();
  const [pickerVisible, setPickerVisible] = useState<boolean>(false);

  const addresses = user?.addresses || [];

  const handleSetDefault = async (id: string) => {
    await setDefaultAddress(id);
  };

  const handleDeleteAddress = (id: string) => {
    Alert.alert('Delete Address', 'Are you sure you want to remove this address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteAddress(id);
        },
      },
    ]);
  };

  const handleConfirmPickedAddress = async (picked: PickedAddressPayload) => {
    await addAddress({
      title: picked.title,
      street: picked.street,
      city: picked.city,
      state: picked.state,
      formattedAddress: picked.formattedAddress,
      placeId: picked.placeId,
      latitude: picked.latitude,
      longitude: picked.longitude,
      isDefault: addresses.length === 0 || picked.isDefault,
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <Header
        title="My Addresses"
        rightAction={
          <TouchableOpacity onPress={() => setPickerVisible(true)} style={styles.addBtn}>
            <Ionicons name="add" size={24} color={Colors.primary} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {addresses.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="map-outline" size={34} color={Colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No Saved Addresses Yet</Text>
            <Text style={styles.emptySub}>
              Search with Google Autocomplete or drop a pin on Google Maps so deliveries reach your exact doorstep.
            </Text>
          </View>
        ) : (
          addresses.map((address) => {
            const hasCoords =
              typeof address.latitude === 'number' && typeof address.longitude === 'number';
            return (
              <View
                key={address.id}
                style={[
                  styles.addressCard,
                  address.isDefault && styles.defaultAddressCard,
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.tagRow}>
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagText}>{address.title}</Text>
                    </View>
                    {address.isDefault && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>DEFAULT</Text>
                      </View>
                    )}
                    {hasCoords && (
                      <View style={styles.gpsBadge}>
                        <Ionicons name="location" size={11} color={Colors.success} />
                        <Text style={styles.gpsBadgeText}>MAP PINNED</Text>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    onPress={() => handleDeleteAddress(address.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={Colors.error} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.streetText}>{address.street}</Text>
                <Text style={styles.cityText}>
                  {address.city}, {address.state}
                </Text>

                {!address.isDefault && (
                  <TouchableOpacity
                    onPress={() => handleSetDefault(address.id)}
                    style={styles.setDefaultRow}
                  >
                    <Ionicons name="radio-button-off" size={16} color={Colors.primary} />
                    <Text style={styles.setDefaultText}>Set as default address</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}

        <CustomButton
          title="Add Address on Google Maps"
          variant="outline"
          onPress={() => setPickerVisible(true)}
          icon={<Ionicons name="map-outline" size={20} color={Colors.primary} />}
          iconPosition="left"
          style={{ marginTop: 8 }}
        />
      </ScrollView>

      <AddressPickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onConfirm={handleConfirmPickedAddress}
        submitLabel="Save Delivery Address"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.lightPurple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  emptyCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.lightPurple,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.primaryText,
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    color: Colors.secondaryText,
    textAlign: 'center',
    lineHeight: 20,
  },
  addressCard: {
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: Colors.border,
    shadowColor: Colors.shadowColor,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  defaultAddressCard: {
    borderColor: Colors.primary,
    backgroundColor: '#FAF9FF',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagBadge: {
    backgroundColor: Colors.lightPurple,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  defaultBadge: {
    backgroundColor: Colors.accentYellow,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  defaultBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#15152D',
  },
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#E8F8F0',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gpsBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: Colors.success,
  },
  streetText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primaryText,
    marginBottom: 4,
  },
  cityText: {
    fontSize: 13,
    color: Colors.secondaryText,
    marginBottom: 10,
  },
  setDefaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
  },
  setDefaultText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
});
