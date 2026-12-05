import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../constants/colors';
import { Promotion } from '../types';
import { formatNaira } from '../utils/currency';

interface PromoBannerProps {
  promotions: Promotion[];
  onPressShopNow?: (promotion: Promotion) => void;
  onPressApplyCode?: (promotion: Promotion) => void;
}

const BANNER_GRADIENTS: readonly [string, string, string][] = [
  ['#5135ED', '#3925C5', '#281B9B'],
  ['#0F766E', '#0D9488', '#115E59'],
  ['#C2410C', '#EA580C', '#9A3412'],
  ['#6D28D9', '#7C3AED', '#4C1D95'],
];

const formatPromoHeadline = (promo: Promotion): string => {
  if (promo.discountPercentage && promo.discountPercentage > 0) {
    return `${promo.discountPercentage}% OFF`;
  }
  if (promo.fixedDiscountNaira && promo.fixedDiscountNaira > 0) {
    return `${formatNaira(promo.fixedDiscountNaira)} OFF`;
  }
  return 'Special Offer';
};

const formatPromoBadgeShort = (promo: Promotion): string => {
  if (promo.discountPercentage && promo.discountPercentage > 0) {
    return `${promo.discountPercentage}%`;
  }
  if (promo.fixedDiscountNaira && promo.fixedDiscountNaira > 0) {
    return promo.fixedDiscountNaira >= 1000
      ? `₦${Math.round(promo.fixedDiscountNaira / 1000)}K`
      : `₦${promo.fixedDiscountNaira}`;
  }
  return 'DEAL';
};

const formatExpiryLabel = (expiresAt?: string): string | null => {
  if (!expiresAt) return null;
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  return `Ends ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
};

export const PromoBanner: React.FC<PromoBannerProps> = ({
  promotions,
  onPressShopNow,
  onPressApplyCode,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);

  if (!promotions || promotions.length === 0) {
    return null;
  }

  // Horizontal screen width minus HomeScreen's 16px left + 16px right padding
  const screenWidth = Dimensions.get('window').width;
  const cardWidth = screenWidth - 32;
  const isCarousel = promotions.length > 1;
  const carouselCardWidth = cardWidth - 18;
  const cardGap = 12;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    const index = Math.round(offsetX / (carouselCardWidth + cardGap));
    if (index >= 0 && index < promotions.length && index !== activeIndex) {
      setActiveIndex(index);
    }
  };

  const renderCard = (promo: Promotion, index: number) => {
    const colors = BANNER_GRADIENTS[index % BANNER_GRADIENTS.length];
    const headline = formatPromoHeadline(promo);
    const shortBadge = formatPromoBadgeShort(promo);
    const expiryLabel = formatExpiryLabel(promo.expiresAt);
    const minOrderLabel =
      promo.minOrderValueNaira && promo.minOrderValueNaira > 0
        ? `Min. order ${formatNaira(promo.minOrderValueNaira)}`
        : null;
    const subtitle =
      promo.description?.trim() ||
      `Apply code ${promo.code} at checkout to save on your order.`;

    return (
      <LinearGradient
        key={promo.id}
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.bannerContainer,
          isCarousel && { width: carouselCardWidth, marginRight: index === promotions.length - 1 ? 0 : cardGap },
        ]}
      >
        {/* Decorative background glow accents */}
        <View style={styles.glowCircleOne} />
        <View style={styles.glowCircleTwo} />

        {/* Left Content */}
        <View style={styles.textContainer}>
          <View style={styles.tagRow}>
            <View style={styles.tagBadge}>
              <Ionicons name="pricetag" size={10} color="#FFD752" />
              <Text style={styles.tagText}>PROMO</Text>
            </View>
            {expiryLabel && (
              <Text style={styles.metaPillText} numberOfLines={1}>
                {expiryLabel}
              </Text>
            )}
          </View>

          <Text style={styles.mainHeading} numberOfLines={1}>
            {headline}
          </Text>
          <Text style={styles.subHeading} numberOfLines={2}>
            {subtitle}
          </Text>

          {minOrderLabel && (
            <Text style={styles.minOrderText} numberOfLines={1}>
              {minOrderLabel}
            </Text>
          )}

          <View style={styles.actionsRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => onPressShopNow?.(promo)}
              style={styles.shopNowButton}
            >
              <Text style={styles.shopNowText}>Shop Now</Text>
              <Ionicons name="arrow-forward" size={13} color="#15152D" />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => onPressApplyCode?.(promo)}
              style={styles.codePill}
            >
              <Text style={styles.codePillLabel} numberOfLines={1}>
                {promo.code}
              </Text>
              <Ionicons name="sparkles" size={12} color="#FFD752" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Right Visual Offer Emblem (No mock product photo) */}
        <View style={styles.emblemContainer}>
          <View style={styles.emblemCircle}>
            <Text style={styles.emblemValue} numberOfLines={1} adjustsFontSizeToFit>
              {shortBadge}
            </Text>
            <Text style={styles.emblemSub}>OFF</Text>
          </View>
        </View>
      </LinearGradient>
    );
  };

  if (!isCarousel) {
    return <View style={styles.singleWrapper}>{renderCard(promotions[0], 0)}</View>;
  }

  return (
    <View style={styles.carouselWrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={carouselCardWidth + cardGap}
        decelerationRate="fast"
        onMomentumScrollEnd={handleScroll}
        contentContainerStyle={styles.carouselContent}
      >
        {promotions.map((promo, index) => renderCard(promo, index))}
      </ScrollView>

      <View style={styles.dotsRow}>
        {promotions.map((promo, index) => (
          <View
            key={`dot-${promo.id}`}
            style={[
              styles.dot,
              index === activeIndex && styles.dotActive,
            ]}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  singleWrapper: {
    marginVertical: 12,
  },
  carouselWrapper: {
    marginVertical: 12,
  },
  carouselContent: {
    paddingRight: 4,
  },
  bannerContainer: {
    borderRadius: 24,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 164,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 6,
  },
  glowCircleOne: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    top: -40,
    left: -20,
  },
  glowCircleTwo: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 201, 40, 0.12)',
    bottom: -30,
    right: 50,
  },
  textContainer: {
    flex: 1,
    zIndex: 2,
    justifyContent: 'center',
    paddingRight: 12,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  tagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 201, 40, 0.22)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFD752',
    letterSpacing: 0.6,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.82)',
  },
  mainHeading: {
    fontSize: 25,
    fontWeight: '900',
    color: Colors.white,
    letterSpacing: -0.5,
  },
  subHeading: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 18,
    marginTop: 2,
    marginBottom: 6,
  },
  minOrderText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.75)',
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  shopNowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.accentYellow,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  shopNowText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#15152D',
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    borderStyle: 'dashed',
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 18,
  },
  codePillLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.white,
    letterSpacing: 0.6,
  },
  emblemContainer: {
    width: 82,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  emblemCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  emblemValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFD752',
    letterSpacing: -0.5,
  },
  emblemSub: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.white,
    letterSpacing: 1,
    marginTop: -2,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.border,
  },
  dotActive: {
    width: 18,
    backgroundColor: Colors.primary,
  },
});
