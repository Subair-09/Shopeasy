import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/colors';
import { useAuth } from '../../context/AuthContext';

export default function OtpVerificationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    email?: string;
    name?: string;
    mode?: string;
    debugOtp?: string;
  }>();

  const email = (params.email || '').toLowerCase().trim();
  const mode = params.mode || 'login';
  const debugOtp = params.debugOtp;

  const { verifyOtp, resendOtp } = useAuth();

  const [code, setCode] = useState<string>('');
  const [timer, setTimer] = useState<number>(30);
  const [canResend, setCanResend] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [resending, setResending] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const inputRef = useRef<any>(null);

  useEffect(() => {
    // Focus input on mount
    const timeout = setTimeout(() => {
      inputRef.current?.focus();
    }, 400);

    return () => clearTimeout(timeout);
  }, []);

  // Countdown timer for Resend button
  useEffect(() => {
    let interval: any;
    if (timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    } else {
      setCanResend(true);
    }
    return () => clearInterval(interval);
  }, [timer]);

  const handleVerify = async () => {
    if (!code || code.trim().length !== 6) {
      setError('Please enter the full 6-digit verification code.');
      return;
    }

    setError('');
    setLoading(true);

    const result = await verifyOtp(email, code.trim());
    setLoading(false);

    if (result.success) {
      Alert.alert(
        'Verified Successfully!',
        mode === 'signup'
          ? 'Your customer account is now fully verified. Welcome to ShopEasy!'
          : 'Welcome back to ShopEasy!',
        [
          {
            text: 'Continue',
            onPress: () => router.replace('/(tabs)/home'),
          },
        ]
      );
    } else {
      setError(result.message || 'Invalid verification code. Please check your email.');
    }
  };

  const handleResend = async () => {
    if (!canResend || resending) return;

    setResending(true);
    setError('');

    const res = await resendOtp(email);
    setResending(false);

    if (res.success) {
      setTimer(45);
      setCanResend(false);
      Alert.alert(
        'Code Resent!',
        `A new 6-digit verification code has been sent to ${email} via Resend.`
      );
    } else {
      Alert.alert('Resend Failed', res.message || 'Unable to resend verification code.');
    }
  };

  // Render individual OTP digit box
  const renderBoxes = () => {
    const boxes = [];
    for (let i = 0; i < 6; i++) {
      const digit = code[i] || '';
      const isCurrent = i === code.length;
      const isFilled = Boolean(digit);

      boxes.push(
        <View
          key={i}
          style={[
            styles.otpBox,
            isCurrent && styles.otpBoxCurrent,
            isFilled && styles.otpBoxFilled,
            Boolean(error) && styles.otpBoxError,
          ]}
        >
          <Text style={styles.otpDigit}>{digit}</Text>
        </View>
      );
    }
    return boxes;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={22} color={Colors.primaryText} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Verification</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.content}>
          {/* Icon Badge */}
          <View style={styles.iconCircle}>
            <Ionicons name="mail-unread-outline" size={40} color={Colors.primary} />
          </View>

          <Text style={styles.title}>Check Your Email</Text>
          <Text style={styles.subtitle}>
            We have sent a 6-digit verification code to
          </Text>
          <Text style={styles.emailText}>{email || 'your email address'}</Text>

          {/* OTP Input Boxes */}
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => inputRef.current?.focus()}
            style={styles.otpContainer}
          >
            {renderBoxes()}
          </TouchableOpacity>

          {/* Hidden Actual Input */}
          <TextInput
            ref={inputRef}
            value={code}
            onChangeText={(text) => {
              const cleaned = text.replace(/[^0-9]/g, '').slice(0, 6);
              setCode(cleaned);
              if (error) setError('');
              if (cleaned.length === 6) {
                // Auto trigger verify when 6 digits are typed
                setTimeout(() => {
                  verifyOtp(email, cleaned).then((r) => {
                    if (r.success) {
                      router.replace('/(tabs)/home');
                    } else {
                      setError(r.message || 'Invalid verification code.');
                    }
                  });
                }, 200);
              }
            }}
            keyboardType="number-pad"
            maxLength={6}
            style={styles.hiddenInput}
            caretHidden
            autoFocus
          />

          {/* Error Message */}
          {Boolean(error) && (
            <View style={styles.errorContainer}>
              <Ionicons name="alert-circle" size={16} color="#E94B59" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Verify Button */}
          <TouchableOpacity
            style={[
              styles.verifyButton,
              code.length === 6 ? styles.verifyButtonActive : styles.verifyButtonDisabled,
            ]}
            onPress={handleVerify}
            disabled={code.length !== 6 || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.verifyButtonText}>Verify & Continue</Text>
            )}
          </TouchableOpacity>

          {/* Resend Section */}
          <View style={styles.resendSection}>
            <Text style={styles.resendPrompt}>Didn't receive the email code?</Text>
            {canResend ? (
              <TouchableOpacity
                onPress={handleResend}
                disabled={resending}
                activeOpacity={0.7}
              >
                <Text style={styles.resendButtonText}>
                  {resending ? 'Sending...' : 'Resend Code'}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.timerText}>
                Resend code in <Text style={{ color: Colors.primary, fontWeight: '700' }}>00:{timer < 10 ? `0${timer}` : timer}</Text>
              </Text>
            )}
          </View>

          {/* Security & Service Note */}
          <View style={styles.footerNote}>
            <Ionicons name="shield-checkmark-outline" size={14} color="#77778D" />
            <Text style={styles.footerNoteText}>
              Powered by Resend Secure Email Verification
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F7F7FC',
    borderWidth: 1,
    borderColor: '#E8E7F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#15152D',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    paddingTop: 24,
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 28,
    backgroundColor: '#EEEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#15152D',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    color: '#77778D',
    textAlign: 'center',
  },
  emailText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 4,
    marginBottom: 28,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 16,
  },
  otpBox: {
    width: 46,
    height: 54,
    borderRadius: 14,
    backgroundColor: '#F7F7FC',
    borderWidth: 1.5,
    borderColor: '#E8E7F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxCurrent: {
    borderColor: Colors.primary,
    backgroundColor: '#FFFFFF',
  },
  otpBoxFilled: {
    borderColor: Colors.primary,
    backgroundColor: '#EEEAFE',
  },
  otpBoxError: {
    borderColor: '#E94B59',
  },
  otpDigit: {
    fontSize: 22,
    fontWeight: '800',
    color: '#15152D',
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    width: 1,
    height: 1,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    marginBottom: 16,
    paddingHorizontal: 12,
  },
  errorText: {
    fontSize: 12,
    color: '#E94B59',
    fontWeight: '600',
  },
  verifyButton: {
    width: '100%',
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  verifyButtonActive: {
    backgroundColor: Colors.primary,
  },
  verifyButtonDisabled: {
    backgroundColor: '#C5C0F5',
  },
  verifyButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  resendSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 24,
  },
  resendPrompt: {
    fontSize: 13,
    color: '#77778D',
  },
  resendButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  timerText: {
    fontSize: 13,
    color: '#77778D',
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 'auto',
    marginBottom: 20,
  },
  footerNoteText: {
    fontSize: 11,
    color: '#77778D',
    fontWeight: '500',
  },
});
