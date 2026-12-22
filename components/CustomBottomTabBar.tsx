import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import { launchLeafCameraCapture } from '../services/cameraBridgeService';

interface CustomTabBarProps {
  state: {
    index: number;
    routes: ReadonlyArray<{ key: string; name: string; params?: object }>;
  };
  navigation: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
    navigate: (name: string, params?: object) => void;
  };
}

interface TabMeta {
  routeName: string;
  label: string;
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const LEFT_TABS: TabMeta[] = [
  { routeName: 'index', label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { routeName: 'explore', label: 'Informasi', activeIcon: 'book', inactiveIcon: 'book-outline' },
];

const RIGHT_TABS: TabMeta[] = [
  { routeName: 'history', label: 'Riwayat', activeIcon: 'time', inactiveIcon: 'time-outline' },
  { routeName: 'profile', label: 'Profil', activeIcon: 'person', inactiveIcon: 'person-outline' },
];

const BUTTON_SIZE = 64;
const TOP_OVERHANG = 36;
const BAR_BASE_HEIGHT = 66;
const CORNER_RADIUS = 24;
const CRADLE_HALF_SPAN = 58;
const CRADLE_DEPTH = 38;

export function CustomBottomTabBar({ state, navigation }: CustomTabBarProps) {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const safeBottom = Math.max(insets.bottom, 10);
  const barHeight = BAR_BASE_HEIGHT + safeBottom;
  const totalHeight = TOP_OVERHANG + barHeight;
  const cx = width / 2;
  const y0 = TOP_OVERHANG;

  const surfaceFill = isDark ? '#1F2937' : '#FFFFFF';
  const topBorderColor = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)';
  const outerShadowColor = isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(15, 23, 42, 0.04)';
  const innerShadowColor = isDark ? 'rgba(0, 0, 0, 0.40)' : 'rgba(15, 23, 42, 0.06)';

  // Satu kurva Cubic Bezier utuh: sudut luar melengkung + cekungan S-curve konsentris di tengah
  const topCurvePath = [
    `M 0 ${y0 + CORNER_RADIUS}`,
    `Q 0 ${y0} ${CORNER_RADIUS} ${y0}`,
    `L ${cx - CRADLE_HALF_SPAN} ${y0}`,
    `C ${cx - 39} ${y0} ${cx - 36} ${y0 + CRADLE_DEPTH} ${cx} ${y0 + CRADLE_DEPTH}`,
    `C ${cx + 36} ${y0 + CRADLE_DEPTH} ${cx + 39} ${y0} ${cx + CRADLE_HALF_SPAN} ${y0}`,
    `L ${width - CORNER_RADIUS} ${y0}`,
    `Q ${width} ${y0} ${width} ${y0 + CORNER_RADIUS}`,
  ].join(' ');

  const fillPath = `${topCurvePath} L ${width} ${totalHeight} L 0 ${totalHeight} Z`;

  const activeRouteName = state.routes[state.index]?.name;
  const styles = getStyles(isDark, totalHeight, safeBottom, cx);

  const handleTabPress = (routeName: string) => {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return;

    const isFocused = activeRouteName === routeName;
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!isFocused && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  const handleCenterCameraPress = async () => {
    const captured = await launchLeafCameraCapture();
    if (captured && activeRouteName !== 'index') {
      navigation.navigate('index');
    }
  };

  const renderTabItem = (tab: TabMeta) => {
    const isFocused = activeRouteName === tab.routeName;
    const activeColor = isDark ? '#34D399' : '#059669';
    const inactiveColor = isDark ? '#9CA3AF' : '#64748B';
    const tintColor = isFocused ? activeColor : inactiveColor;

    return (
      <Pressable
        key={tab.routeName}
        accessibilityRole="tab"
        accessibilityState={isFocused ? { selected: true } : {}}
        accessibilityLabel={tab.label}
        onPress={() => handleTabPress(tab.routeName)}
        style={({ pressed }) => [styles.tabItem, pressed && styles.tabItemPressed]}
      >
        <Ionicons
          name={isFocused ? tab.activeIcon : tab.inactiveIcon}
          size={23}
          color={tintColor}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.tabLabel,
            { color: tintColor, fontWeight: isFocused ? '700' : '500' },
          ]}
        >
          {tab.label}
        </Text>
        <View
          style={[
            styles.activeIndicator,
            isFocused ? { backgroundColor: activeColor } : styles.activeIndicatorHidden,
          ]}
        />
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={styles.rootContainer}>
      {/* LATAR BELAKANG KURVA VEKTOR SVG TUNGGAL (OTOMATIS MENGIKUTI MODE TERANG / GELAP) */}
      <View pointerEvents="none" style={styles.svgBackdrop}>
        <Svg
          key={isDark ? 'tab-svg-dark' : 'tab-svg-light'}
          width={width}
          height={totalHeight}
        >
          {/* Bayangan halus mengikuti kurva vektor di Android & iOS */}
          <Path
            d={topCurvePath}
            fill="none"
            stroke={outerShadowColor}
            strokeWidth={7}
            strokeLinecap="round"
          />
          <Path
            d={topCurvePath}
            fill="none"
            stroke={innerShadowColor}
            strokeWidth={3}
            strokeLinecap="round"
          />
          {/* Permukaan utama bar navigasi */}
          <Path d={fillPath} fill={surfaceFill} />
          {/* Garis tepi atas tipis presisi */}
          <Path
            d={topCurvePath}
            fill="none"
            stroke={topBorderColor}
            strokeWidth={1}
          />
        </Svg>
      </View>

      {/* BARIS ITEM TAB SEJAJAR DENGAN RUANG TENGAH UNTUK TOMBOL KAMERA */}
      <View pointerEvents="box-none" style={styles.tabRow}>
        {LEFT_TABS.map(renderTabItem)}

        <View pointerEvents="none" style={styles.centerSpacer} />

        {RIGHT_TABS.map(renderTabItem)}
      </View>

      {/* TOMBOL KAMERA BULAT BERSIH TANPA SHADOW EMAS */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Buka Kamera untuk Memotret Daun Jagung"
        onPress={handleCenterCameraPress}
        style={({ pressed }) => [
          styles.cameraButton,
          pressed && styles.cameraButtonPressed,
        ]}
      >
        <Ionicons name="camera" size={30} color="#111827" />
      </Pressable>
    </View>
  );
}

const getStyles = (
  isDark: boolean,
  totalHeight: number,
  safeBottom: number,
  cx: number
) =>
  StyleSheet.create({
    rootContainer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: totalHeight,
      backgroundColor: 'transparent',
    },
    svgBackdrop: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    tabRow: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: TOP_OVERHANG,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingBottom: safeBottom,
      paddingHorizontal: 6,
    },
    tabItem: {
      flex: 1,
      minHeight: 50,
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingBottom: 2,
    },
    tabItemPressed: {
      opacity: 0.7,
    },
    tabLabel: {
      fontSize: 11,
      marginTop: 4,
    },
    activeIndicator: {
      width: 18,
      height: 3,
      borderRadius: 1.5,
      marginTop: 4,
    },
    activeIndicatorHidden: {
      backgroundColor: 'transparent',
    },
    centerSpacer: {
      flex: 1.35,
    },
    cameraButton: {
      position: 'absolute',
      top: TOP_OVERHANG - BUTTON_SIZE / 2,
      left: cx - BUTTON_SIZE / 2,
      width: BUTTON_SIZE,
      height: BUTTON_SIZE,
      borderRadius: BUTTON_SIZE / 2,
      backgroundColor: '#F59E0B',
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 0,
    },
    cameraButtonPressed: {
      backgroundColor: '#D97706',
      transform: [{ scale: 0.93 }],
    },
  });
