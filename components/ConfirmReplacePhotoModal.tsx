import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import {
  registerReplaceConfirmHandler,
  ReplaceConfirmRequest,
} from '../services/cameraBridgeService';

export function ConfirmReplacePhotoModal() {
  const { isDark } = useTheme();
  const styles = getStyles(isDark);
  const [request, setRequest] = useState<ReplaceConfirmRequest | null>(null);

  useEffect(() => {
    const unregister = registerReplaceConfirmHandler((nextRequest) => {
      setRequest(nextRequest);
    });
    return unregister;
  }, []);

  const handleDecision = (confirmed: boolean) => {
    const current = request;
    setRequest(null);
    if (current) {
      current.resolve(confirmed);
    }
  };

  const isCamera = request?.source === 'camera';
  const sourceLabel = isCamera ? 'Kamera' : 'Galeri';

  const message = request?.hasResult
    ? `Foto dan hasil diagnosa sebelumnya sudah tersedia. Apakah Anda ingin mengambil gambar lain lagi dari ${sourceLabel}?`
    : `Saat ini sudah ada foto yang dipilih. Apakah Anda yakin ingin mengambil gambar lain lagi dari ${sourceLabel}?`;

  return (
    <Modal
      visible={request !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => handleDecision(false)}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <Ionicons
              name={isCamera ? 'camera' : 'images'}
              size={28}
              color="#111827"
            />
          </View>

          <Text style={styles.title}>Ambil Gambar Lain Lagi?</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.buttonGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tidak"
              onPress={() => handleDecision(false)}
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.cancelBtnText}>TIDAK</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ya"
              onPress={() => handleDecision(true)}
              style={({ pressed }) => [
                styles.confirmBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.confirmBtnText}>YA</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const getStyles = (isDark: boolean) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.58)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    card: {
      width: '100%',
      maxWidth: 340,
      backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
      borderRadius: 20,
      paddingHorizontal: 22,
      paddingTop: 24,
      paddingBottom: 20,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? '#374151' : '#E5E7EB',
      elevation: 10,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.25,
      shadowRadius: 12,
    },
    iconBadge: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: '#F59E0B',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 14,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#F9FAFB' : '#111827',
      textAlign: 'center',
      marginBottom: 8,
    },
    message: {
      fontSize: 14,
      lineHeight: 21,
      color: isDark ? '#D1D5DB' : '#4B5563',
      textAlign: 'center',
      marginBottom: 22,
    },
    buttonGroup: {
      width: '100%',
      flexDirection: 'row',
      gap: 10,
    },
    confirmBtn: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: '#059669',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 16,
    },
    confirmBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    cancelBtn: {
      flex: 1,
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: isDark ? '#374151' : '#F3F4F6',
      borderWidth: 1,
      borderColor: isDark ? '#4B5563' : '#D1D5DB',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 16,
    },
    cancelBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: isDark ? '#E5E7EB' : '#374151',
    },
    btnPressed: {
      opacity: 0.82,
      transform: [{ scale: 0.98 }],
    },
  });
