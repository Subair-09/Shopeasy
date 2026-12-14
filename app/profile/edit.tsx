import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/colors';
import { Header } from '../../components/Header';
import { CustomInput } from '../../components/CustomInput';
import { CustomButton } from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { uploadCustomerAvatarAPI } from '../../services/api';

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, updateProfile } = useAuth();

  const [name, setName] = useState<string>(user?.name || '');
  const [email] = useState<string>(user?.email || '');
  const [phone, setPhone] = useState<string>(user?.phone || '');
  const [avatarUri, setAvatarUri] = useState<string>(user?.avatar || DEFAULT_AVATAR);
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const processSelectedAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    if (!asset.base64) {
      Alert.alert('Upload Error', 'Could not read image data. Please try another photo.');
      return;
    }

    const previousAvatar = avatarUri;
    setAvatarUri(asset.uri);
    setUploadingAvatar(true);

    try {
      const mimeType = asset.mimeType || 'image/jpeg';
      const uploadedUrl = await uploadCustomerAvatarAPI(asset.base64, mimeType);
      await updateProfile({ avatar: uploadedUrl });
      setAvatarUri(uploadedUrl);
      Alert.alert('Photo Updated', 'Your profile picture has been uploaded and saved.');
    } catch (err: any) {
      setAvatarUri(previousAvatar);
      Alert.alert(
        'Upload Failed',
        err?.message || 'Unable to upload profile picture. Please try again.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const pickFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Permission Required',
          'Please allow ShopEasy to access your photo library in your device settings.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        await processSelectedAsset(result.assets[0]);
      }
    } catch (err: any) {
      Alert.alert('Gallery Error', err?.message || 'Unable to open photo gallery.');
    }
  };

  const takePhotoWithCamera = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera Permission Required',
          'Please allow ShopEasy to access your camera in your device settings.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        await processSelectedAsset(result.assets[0]);
      }
    } catch (err: any) {
      Alert.alert('Camera Error', err?.message || 'Unable to launch camera.');
    }
  };

  const handleChoosePhoto = () => {
    if (uploadingAvatar) return;

    if (Platform.OS === 'web') {
      pickFromGallery();
      return;
    }

    Alert.alert('Update Profile Picture', 'Choose how you want to upload your photo', [
      { text: 'Take Photo', onPress: takePhotoWithCamera },
      { text: 'Choose from Gallery', onPress: pickFromGallery },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Validation Error', 'Full Name is required.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        avatar: avatarUri,
      });

      Alert.alert('Profile Updated', 'Your profile details have been saved successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not update your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <Header title="Edit Profile" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Avatar Section */}
        <View style={styles.avatarSection}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleChoosePhoto}
            disabled={uploadingAvatar}
            style={styles.avatarWrapper}
          >
            <Image
              source={{ uri: avatarUri || DEFAULT_AVATAR }}
              style={styles.avatarImage}
            />
            {uploadingAvatar && (
              <View style={styles.uploadingOverlay}>
                <ActivityIndicator size="small" color={Colors.white} />
              </View>
            )}
            <View style={styles.cameraBadge}>
              <Ionicons name="camera" size={16} color={Colors.white} />
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleChoosePhoto} disabled={uploadingAvatar}>
            <Text style={styles.changePhotoText}>
              {uploadingAvatar ? 'Uploading photo...' : 'Tap to change profile picture'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Inputs */}
        <View style={styles.formContainer}>
          <CustomInput
            label="Full Name"
            placeholder="Full Name"
            iconName="person-outline"
            value={name}
            onChangeText={setName}
          />

          <CustomInput
            label="Email Address"
            placeholder="Email Address"
            iconName="mail-outline"
            keyboardType="email-address"
            value={email}
            editable={false}
          />

          <CustomInput
            label="Phone Number"
            placeholder="Phone Number"
            iconName="call-outline"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />

          <CustomButton
            title="Save Changes"
            onPress={handleSave}
            loading={saving}
            disabled={uploadingAvatar}
            style={{ marginTop: 12 }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  scrollContent: {
    padding: 24,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: 28,
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 3,
    borderColor: Colors.lightPurple,
    backgroundColor: Colors.inputBackground,
  },
  uploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: 'rgba(21, 21, 45, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.white,
  },
  changePhotoText: {
    fontSize: 13,
    color: Colors.primary,
    marginTop: 10,
    fontWeight: '700',
  },
  formContainer: {
    width: '100%',
  },
});
