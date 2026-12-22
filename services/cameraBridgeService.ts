import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

export type PhotoSource = 'camera' | 'gallery';

export interface CapturedLeafPhoto {
  uri: string;
  base64: string | null;
  timestamp: number;
}

export interface ActivePhotoState {
  hasPhoto: boolean;
  hasResult: boolean;
  isAnalyzing: boolean;
}

export interface ReplaceConfirmRequest {
  source: PhotoSource;
  hasResult: boolean;
  resolve: (confirmed: boolean) => void;
}

type CameraCaptureListener = (photo: CapturedLeafPhoto) => void;
type ConfirmModalHandler = (request: ReplaceConfirmRequest) => void;

const listeners = new Set<CameraCaptureListener>();
let pendingPhoto: CapturedLeafPhoto | null = null;
let isLaunchingPicker = false;

let activePhotoState: ActivePhotoState = {
  hasPhoto: false,
  hasResult: false,
  isAnalyzing: false,
};

let confirmModalHandler: ConfirmModalHandler | null = null;

export function setActivePhotoState(next: ActivePhotoState): void {
  activePhotoState = { ...next };
}

export function registerReplaceConfirmHandler(
  handler: ConfirmModalHandler | null
): () => void {
  confirmModalHandler = handler;
  return () => {
    if (confirmModalHandler === handler) {
      confirmModalHandler = null;
    }
  };
}

export function subscribeCameraCapture(listener: CameraCaptureListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function consumePendingCameraPhoto(): CapturedLeafPhoto | null {
  const photo = pendingPhoto;
  pendingPhoto = null;
  return photo;
}

function deliverCapturedPhoto(captured: CapturedLeafPhoto): void {
  if (listeners.size > 0) {
    pendingPhoto = null;
    listeners.forEach((cb) => {
      try {
        cb(captured);
      } catch (err) {
        console.warn('Listener foto gagal memproses gambar:', err);
      }
    });
  } else {
    pendingPhoto = captured;
  }
}

/**
 * Meminta konfirmasi pop-up ke petani jika sudah ada foto yang sedang aktif di layar.
 * Jika belum ada foto, langsung mengembalikan true tanpa memunculkan pop-up.
 */
export async function confirmBeforeReplacingPhoto(source: PhotoSource): Promise<boolean> {
  if (activePhotoState.isAnalyzing) {
    Alert.alert(
      'Diagnosa Sedang Berjalan',
      'Mohon tunggu proses analisa daun jagung selesai terlebih dahulu.'
    );
    return false;
  }

  if (!activePhotoState.hasPhoto) {
    return true;
  }

  return new Promise<boolean>((resolve) => {
    if (confirmModalHandler) {
      confirmModalHandler({
        source,
        hasResult: activePhotoState.hasResult,
        resolve,
      });
    } else {
      // Fallback aman jika handler modal belum terpasang
      Alert.alert(
        'Ambil Gambar Lain?',
        'Saat ini sudah ada foto yang dipilih. Apakah Anda ingin mengambil gambar lain lagi?',
        [
          { text: 'TIDAK', style: 'cancel', onPress: () => resolve(false) },
          { text: 'YA', onPress: () => resolve(true) },
        ]
      );
    }
  });
}

/**
 * Membuka kamera perangkat dengan konfirmasi pop-up otomatis jika sudah ada foto terpilih.
 * Mengembalikan true jika petani berhasil mengambil foto baru.
 */
export async function launchLeafCameraCapture(): Promise<boolean> {
  if (isLaunchingPicker) {
    return false;
  }

  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {}

  const allowed = await confirmBeforeReplacingPhoto('camera');
  if (!allowed) {
    return false;
  }

  isLaunchingPicker = true;

  try {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Izin Kamera Diperlukan',
        'Aktifkan izin kamera pada pengaturan HP agar aplikasi dapat memotret daun jagung.'
      );
      return false;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      deliverCapturedPhoto({
        uri: result.assets[0].uri,
        base64: result.assets[0].base64 || null,
        timestamp: Date.now(),
      });
      return true;
    }

    return false;
  } catch (err) {
    console.warn('Gagal membuka kamera:', err);
    Alert.alert('Kamera Tidak Dapat Dibuka', 'Silakan coba tekan tombol kamera sekali lagi.');
    return false;
  } finally {
    isLaunchingPicker = false;
  }
}

/**
 * Membuka galeri perangkat dengan konfirmasi pop-up otomatis jika sudah ada foto terpilih.
 * Mengembalikan foto baru jika dipilih, atau null jika dibatalkan.
 */
export async function launchLeafGalleryPicker(): Promise<CapturedLeafPhoto | null> {
  if (isLaunchingPicker) {
    return null;
  }

  const allowed = await confirmBeforeReplacingPhoto('gallery');
  if (!allowed) {
    return null;
  }

  isLaunchingPicker = true;

  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      return {
        uri: result.assets[0].uri,
        base64: result.assets[0].base64 || null,
        timestamp: Date.now(),
      };
    }

    return null;
  } catch (err) {
    console.warn('Gagal membuka galeri:', err);
    Alert.alert('Galeri Tidak Dapat Dibuka', 'Silakan coba tekan tombol galeri sekali lagi.');
    return null;
  } finally {
    isLaunchingPicker = false;
  }
}
