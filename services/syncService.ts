import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import axios from 'axios';
import Constants from 'expo-constants';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import {
  deleteHistoryItem,
  getHistory,
  getPendingSyncItems,
  markHistoryAsSynced
} from './historyService';
import { FarmerProfile, getFarmerProfile } from './profileService';
import { UserRegion } from './regionService';

/**
 * =========================================================================
 * KONFIGURASI SERVER CLOUD / TUNNEL (UNTUK DIAKSES ORANG LAIN)
 * =========================================================================
 * remote-config URL menunjuk ke file 'server-url.txt' di GitHub.
 * Begitu URL server/tunnel/hosting berganti, cukup ubah satu baris di GitHub:
 * seluruh HP petani di lapangan akan otomatis terhubung ke URL baru!
 */
export const REMOTE_CONFIG_URL = 'https://raw.githubusercontent.com/ricald2004-rgb/ClientJagung/main/server-url.txt';

/**
 * Mode Server Lokal / Cloudflare Tunnel Laptop:
 * Saat PREFER_LOCAL_SERVER = false (mode produksi/APK), aplikasi otomatis membaca
 * URL server terbaru dari server-url.txt di GitHub (REMOTE_CONFIG_URL).
 * Ubah ke true hanya saat debugging lokal agar tidak menimpa URL tunnel laptop.
 */
export const PREFER_LOCAL_SERVER = false;

export let CLOUD_SERVER_URL: string = 'https://4ac7a996027622b0-154-47-151-67.serveousercontent.com';

const SERVER_URL_STORAGE_KEY = '@milu_sesehati_custom_server_url';
let inMemoryServerUrl: string | null = null;
let lastRemoteFetchTimestamp = 0;

// Inisialisasi awal server URL dari storage jika ada (bersihkan cache lama saat mode lokal aktif)
if (PREFER_LOCAL_SERVER) {
  inMemoryServerUrl = null;
  AsyncStorage.removeItem(SERVER_URL_STORAGE_KEY).catch(() => {});
} else {
  AsyncStorage.getItem(SERVER_URL_STORAGE_KEY)
    .then((val) => {
      if (val && val.trim()) {
        inMemoryServerUrl = val.trim();
      }
    })
    .catch(() => {});
}

/**
 * Mengambil URL server aktif secara dinamis dari GitHub ('Papan Pengumuman').
 * Silent & resilient: Jika offline / gagal fetch, sistem memakai URL terakhir di cache atau fallback lokal.
 */
export async function resolveServerUrlFromRemote(force = false): Promise<string> {
  if (PREFER_LOCAL_SERVER) {
    if (inMemoryServerUrl) {
      inMemoryServerUrl = null;
      await AsyncStorage.removeItem(SERVER_URL_STORAGE_KEY).catch(() => {});
    }
    return getBackendUrl();
  }

  const now = Date.now();
  // Throttle: cegah spam request ke GitHub raw (maksimal sekali tiap 15 detik kecuali force)
  if (!force && lastRemoteFetchTimestamp && now - lastRemoteFetchTimestamp < 15000) {
    return getBackendUrl();
  }

  try {
    // Cache buster timestamp agar raw GitHub selalu memberikan URL terbaru secara instan
    const cacheBuster = `?t=${now}`;
    const response = await axios.get(`${REMOTE_CONFIG_URL}${cacheBuster}`, {
      timeout: 3500,
      headers: {
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
      },
    });

    if (response.status === 200 && typeof response.data === 'string') {
      const fetchedUrl = response.data.trim();
      if (fetchedUrl.toUpperCase() === 'LOCAL' || fetchedUrl.length === 0) {
        lastRemoteFetchTimestamp = now;
        inMemoryServerUrl = null;
        await AsyncStorage.removeItem(SERVER_URL_STORAGE_KEY).catch(() => {});
        return getBackendUrl();
      }
      if (fetchedUrl.startsWith('http://') || fetchedUrl.startsWith('https://')) {
        const cleanUrl = fetchedUrl.replace(/\/+$/, '');
        lastRemoteFetchTimestamp = now;
        if (cleanUrl !== inMemoryServerUrl) {
          console.log(`🌐 [DYNAMIC RESOLVER] URL server baru diperbarui dari GitHub: ${cleanUrl}`);
          inMemoryServerUrl = cleanUrl;
          await AsyncStorage.setItem(SERVER_URL_STORAGE_KEY, cleanUrl);
        }
        return cleanUrl;
      }
    }
  } catch (err: any) {
    // Senyap: jika tidak ada internet, tetap gunakan cache atau fallback tanpa mengganggu user
  }

  return getBackendUrl();
}

export async function setCustomServerUrl(url: string): Promise<void> {
  const clean = url.trim().replace(/\/+$/, '');
  inMemoryServerUrl = clean;
  await AsyncStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
}

export async function getCustomServerUrl(): Promise<string | null> {
  if (inMemoryServerUrl) return inMemoryServerUrl;
  return AsyncStorage.getItem(SERVER_URL_STORAGE_KEY);
}

export async function resetCustomServerUrl(): Promise<void> {
  inMemoryServerUrl = null;
  await AsyncStorage.removeItem(SERVER_URL_STORAGE_KEY);
}

/**
 * Uji koneksi ke server monitoring (HTTP/HTTPS)
 */
export async function testServerConnection(url?: string): Promise<{ success: boolean; message: string }> {
  try {
    const targetUrl = url && url.trim().length > 0 ? url.trim().replace(/\/+$/, '') : getBackendUrl();
    const response = await axios.get(`${targetUrl}/api/penyakit-info`, {
      timeout: 4500,
    });
    if (response.status === 200 && response.data && response.data.success) {
      return { success: true, message: 'Terhubung dengan lancar ke server dashboard monitoring!' };
    }
    return { success: false, message: 'Server merespons, namun format data tidak sesuai.' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Tidak dapat terhubung ke server.' };
  }
}

/**
 * Otomatis deteksi IP backend:
 * 1. Custom Server dari Penyimpanan (jika disetel manual oleh admin/pengguna)
 * 2. Jika CLOUD_SERVER_URL diisi, gunakan URL Cloud HTTPS
 * 3. Web: localhost:5000
 * 4. HP Fisik / Expo Go: Ambil IP host laptop yang terhubung ke Expo Metro bundler
 * 5. Fallback: IP Wi-Fi laptop aktif saat ini (http://192.168.101.253:5000)
 */
export const getBackendUrl = (): string => {
  // 1. Jika admin/pengguna mengatur custom server URL di HP
  if (inMemoryServerUrl && inMemoryServerUrl.trim().length > 0) {
    return inMemoryServerUrl.trim();
  }

  // 2. Cloud URL HTTPS
  const cloudUrl = String(CLOUD_SERVER_URL || '').trim();
  if (cloudUrl.length > 0) {
    return cloudUrl;
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:5000';
  }

  // 3. Deteksi IP host developer dari berbagai properti Expo SDK (termasuk Expo Go)
  const hostCandidates = [
    Constants.expoConfig?.hostUri,
    (Constants as any).expoGoConfig?.debuggerHost,
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost,
    (Constants as any).manifest2?.extra?.expoClient?.hostUri,
    (Constants as any).manifest?.debuggerHost,
    (Constants as any).linkingUri,
  ];

  for (const candidate of hostCandidates) {
    if (candidate && typeof candidate === 'string') {
      const match = candidate.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
      if (match && match[1] && match[1] !== '127.0.0.1') {
        return `http://${match[1]}:5000`;
      }
    }
  }

  // 4. Fallback IP laptop Wi-Fi aktif saat ini
  return 'http://192.168.101.253:5000';
};

/**
 * Kompres gambar KHUSUS saat akan dikirim ke server dashboard.
 * Ukuran foto asli di HP dipertahankan penuh untuk diagnosa AI,
 * kompresi ini hanya untuk upload agar sangat ringan (<80KB) dan hemat kuota!
 */
export async function compressImageForUpload(imageUri: string): Promise<string | null> {
  try {
    if (!imageUri) return null;
    const manipResult = await manipulateAsync(
      imageUri,
      [{ resize: { width: 640 } }], // Resize maksimal lebar 640px (sangat cukup untuk preview dashboard)
      { compress: 0.6, format: SaveFormat.JPEG, base64: true }
    );
    return manipResult.base64 || null;
  } catch (err: any) {
    console.warn('⚠️ Kompresi upload dilewati:', err.message);
    return null;
  }
}

export const SERVER_BASE_URL = getBackendUrl();

export interface SyncPayload {
  id?: string; // ID unik diagnosa di HP untuk memastikan tidak terjadi duplikasi data di server
  penyakit: string;
  confidence: string;
  top3: Array<{ penyakit: string; confidence: string }>;
  region: UserRegion | null;
  imageUri?: string | null;
  imageBase64?: string | null;
}

// ==========================================
// EVENT SUBSCRIBER SISTEM SINKRONISASI
// ==========================================
type SyncListener = (syncedCount: number) => void;
const syncListeners: Set<SyncListener> = new Set();

export function subscribeSyncEvents(callback: SyncListener): () => void {
  syncListeners.add(callback);
  return () => {
    syncListeners.delete(callback);
  };
}

function notifySyncListeners(count: number): void {
  syncListeners.forEach((cb) => {
    try {
      cb(count);
    } catch (e) {
      console.warn('Error listener sync:', e);
    }
  });
}

/**
 * Sinkronisasi satu hasil diagnosa ke server web dashboard secara otomatis dan senyap (silent)
 * - 'Bukan Objek Jagung' otomatis dikecualikan
 * - Foto otomatis dikompres sebelum dikirim agar cepat & tanpa hambatan
 */
export async function syncDiagnosisToServer(payload: SyncPayload): Promise<boolean> {
  // 1. KECUALIKAN 'Bukan Objek Jagung'
  if (payload.penyakit === 'Bukan Objek Jagung') {
    return false;
  }

  await resolveServerUrlFromRemote().catch(() => {});
  const serverUrl = getBackendUrl();

  // 2. Kompres foto KHUSUS untuk upload
  let uploadBase64 = payload.imageBase64 || null;
  if (payload.imageUri) {
    try {
      const compressed = await compressImageForUpload(payload.imageUri);
      if (compressed) {
        uploadBase64 = compressed;
      }
    } catch {}
  }

  const sendPayload = async (includeImage: boolean, timeoutMs: number = 15000) => {
    let farmerName = 'Petani Jagung';
    let prov = payload.region?.provinsi;
    let kab = payload.region?.kabupaten;
    let kec = payload.region?.kecamatan;
    let des = payload.region?.desa;
    let kelompokTani = '-';
    let noHp = '-';

    // Ambil data profil petani terbaru dari penyimpanan lokal
    try {
      const p = await getFarmerProfile();
      if (p) {
        if (p.nama && p.nama.trim()) farmerName = p.nama.trim();
        if (p.kelompokTani && p.kelompokTani.trim()) kelompokTani = p.kelompokTani.trim();
        if (p.noHp && p.noHp.trim()) noHp = p.noHp.trim();
        if (!prov || prov === 'Tidak Diketahui') prov = p.provinsi;
        if (!kab || kab === 'Tidak Diketahui') kab = p.kabupaten;
        if (!kec || kec === '-') kec = p.kecamatan;
        if (!des || des === '-') des = p.desa;
      }
    } catch {}

    const body = {
      client_id: payload.id || null,
      penyakit: payload.penyakit,
      confidence: payload.confidence,
      top3: payload.top3,
      provinsi: prov || 'Tidak Diketahui',
      kabupaten: kab || 'Tidak Diketahui',
      kecamatan: kec || '-',
      desa: des || '-',
      nama_petani: farmerName,
      kelompok_tani: kelompokTani,
      no_hp: noHp,
      image_url: includeImage && uploadBase64 ? `data:image/jpeg;base64,${uploadBase64}` : null,
    };

    const response = await axios.post(`${serverUrl}/api/diagnosa`, body, {
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    return !!(response.data && response.data.success);
  };

  try {
    const ok = await sendPayload(true, 15000);
    if (ok) {
      console.log(`✅ [SYNC ONLINE] Sukses terkirim ke dashboard (${payload.penyakit})!`);
      return true;
    }
  } catch (err: any) {
    // Jika koneksi putus atau server belum bisa dijangkau
    const isNetworkDown =
      err.code === 'ECONNREFUSED' ||
      err.code === 'ENETUNREACH' ||
      err.code === 'ERR_NETWORK' ||
      err.message?.includes('Network Error');

    if (!isNetworkDown) {
      try {
        // Fallback kirim data teks jika payload foto bermasalah/lambat
        const okFallback = await sendPayload(false, 8000);
        if (okFallback) {
          console.log(`✅ [SYNC FALLBACK] Data tersinkron ke dashboard tanpa foto.`);
          return true;
        }
      } catch {}
    }
  }

  return false;
}

/**
 * Sinkronisasi data profil petani ke server web dashboard secara langsung.
 * Memperbarui nama petani, kelompok tani, nomor WA/HP, dan wilayah pada seluruh riwayat diagnosa di dashboard.
 */
export async function syncFarmerProfileToServer(profile?: FarmerProfile | null): Promise<boolean> {
  try {
    const p = profile || (await getFarmerProfile());
    if (!p || !p.nama) return false;

    await resolveServerUrlFromRemote().catch(() => {});
    const serverUrl = getBackendUrl();
    const body = {
      nama_petani: p.nama.trim(),
      kelompok_tani: (p.kelompokTani && p.kelompokTani.trim()) ? p.kelompokTani.trim() : '-',
      no_hp: (p.noHp && p.noHp.trim()) ? p.noHp.trim() : '-',
      provinsi: p.provinsi || 'Tidak Diketahui',
      kabupaten: p.kabupaten || 'Tidak Diketahui',
      kecamatan: p.kecamatan || '-',
      desa: p.desa || '-',
    };

    const res = await axios.post(`${serverUrl}/api/profile/sync`, body, {
      timeout: 12000,
      headers: { 'Content-Type': 'application/json' },
    });

    if (res.data && res.data.success) {
      console.log(`✅ [PROFIL SYNC] Berhasil sinkronisasi profil petani ke dashboard! (${p.nama} - Poktan: ${body.kelompok_tani}, WA: ${body.no_hp})`);
      return true;
    }
    return false;
  } catch (err: any) {
    console.warn('⚠️ Gagal sinkronisasi profil petani ke server:', err.message);
    return false;
  }
}

let isSyncingInProgress = false;

/**
 * Sinkronisasi seluruh antrean diagnosa offline ke server secara senyap di background.
 * Dilengkapi Mutex Lock (isSyncingInProgress) untuk mencegah duplikasi data jika terpanggil simultan!
 */
export async function syncPendingDiagnoses(): Promise<number> {
  if (isSyncingInProgress) {
    return 0; // Abaikan pemanggilan simultan yang sedang berjalan
  }
  isSyncingInProgress = true;

  try {
    // Perbarui URL server dari GitHub jika ada koneksi
    await resolveServerUrlFromRemote().catch(() => {});

    const pendingItems = await getPendingSyncItems();
    if (pendingItems.length === 0) {
      return 0;
    }

    console.log(`📡 [AUTO-SYNC] Menemukan ${pendingItems.length} diagnosa tertunda di HP, mencoba sinkronisasi ke server...`);
    let syncedCount = 0;

    for (const item of pendingItems) {
      // Kecualikan Bukan Objek Jagung: langsung hapus agar tidak tersimpan di memori HP
      if (item.penyakit === 'Bukan Objek Jagung') {
        await deleteHistoryItem(item.id);
        continue;
      }

      const region: UserRegion = {
        provinsi: item.provinsi || (item.wilayah ? item.wilayah.split(',')[0]?.trim() : 'Tidak Diketahui'),
        kabupaten: item.kabupaten || (item.wilayah ? item.wilayah.split(',')[1]?.trim() : 'Tidak Diketahui'),
        kecamatan: item.kecamatan || undefined,
        desa: item.desa || undefined,
      };

      const success = await syncDiagnosisToServer({
        id: item.id, // Sertakan ID unik agar server dapat mendeteksi & menolak duplikat
        penyakit: item.penyakit,
        confidence: item.confidence,
        top3: item.top3,
        region: region,
        imageUri: item.imageUri,
        imageBase64: item.imageBase64 || null,
      });

      if (success) {
        await markHistoryAsSynced(item.id);
        syncedCount++;
      } else {
        // Jika item pertama gagal (misal server belum online / Wi-Fi belum siap IP),
        // hentikan loop untuk putaran ini agar hemat resource
        console.log(`⏳ [AUTO-SYNC] Server belum merespons, menunda antrean sisa.`);
        break;
      }
    }

    if (syncedCount > 0) {
      console.log(`🎉 [AUTO-SYNC] ${syncedCount} diagnosa berhasil otomatis disinkronkan ke dashboard!`);
      notifySyncListeners(syncedCount);
    }
    return syncedCount;
  } catch (err: any) {
    console.warn('⚠️ [AUTO-SYNC ERROR]:', err.message);
    return 0;
  } finally {
    isSyncingInProgress = false;
  }
}

/**
 * Sinkronisasi seluruh diagnosa (baik pending maupun yang ada di riwayat)
 * Digunakan saat tombol "Sinkronkan Sekarang" ditekan atau saat user ingin memastikan
 * semua data di riwayat HP benar-benar terkirim ke web dashboard!
 */
export async function syncAllHistoryToServer(): Promise<number> {
  if (isSyncingInProgress) {
    return 0;
  }
  isSyncingInProgress = true;

  try {
    const allItems = await getHistory();
    if (allItems.length === 0) return 0;

    let syncedCount = 0;
    for (const item of allItems) {
      if (item.penyakit === 'Bukan Objek Jagung') {
        await deleteHistoryItem(item.id);
        continue;
      }

      const region: UserRegion = {
        provinsi: item.provinsi || (item.wilayah ? item.wilayah.split(',')[0]?.trim() : 'Tidak Diketahui'),
        kabupaten: item.kabupaten || (item.wilayah ? item.wilayah.split(',')[1]?.trim() : 'Tidak Diketahui'),
        kecamatan: item.kecamatan || undefined,
        desa: item.desa || undefined,
      };

      const success = await syncDiagnosisToServer({
        id: item.id, // ID unik diagnosa
        penyakit: item.penyakit,
        confidence: item.confidence,
        top3: item.top3,
        region: region,
        imageUri: item.imageUri,
        imageBase64: item.imageBase64 || null,
      });

      if (success) {
        await markHistoryAsSynced(item.id);
        syncedCount++;
      }
    }

    if (syncedCount > 0) {
      notifySyncListeners(syncedCount);
    }
    return syncedCount;
  } catch (err) {
    console.warn('Gagal sinkronisasi semua riwayat:', err);
    return 0;
  } finally {
    isSyncingInProgress = false;
  }
}

let autoSyncRetryTimers: any[] = [];

function clearAutoSyncTimers() {
  autoSyncRetryTimers.forEach((t) => clearTimeout(t));
  autoSyncRetryTimers = [];
}

/**
 * Memicu rangkaian auto-sync bertahap (progressive retries):
 * - Percobaan 1: 1.5s
 * - Percobaan 2: 4s (ketika Wi-Fi DHCP biasanya sudah selesai)
 * - Percobaan 3: 8s
 * - Percobaan 4: 12s
 */
export function triggerAutoSyncWithRetry(onSynced?: (count: number) => void) {
  clearAutoSyncTimers();

  const retryDelays = [1500, 4000, 8000, 12000];

  retryDelays.forEach((delay) => {
    const timer = setTimeout(async () => {
      const pending = await getPendingSyncItems();
      if (pending.length === 0) {
        clearAutoSyncTimers();
        return;
      }

      const count = await syncPendingDiagnoses();
      if (count > 0 && onSynced) {
        onSynced(count);
      }
    }, delay);

    autoSyncRetryTimers.push(timer);
  });
}

/**
 * Pasang pendengar otomatis koneksi internet (NetInfo)
 * Begitu HP online kembali, seluruh data otomatis terkirim tanpa tombol apa pun!
 */
export function setupAutoSyncListener(onSynced?: (count: number) => void) {
  // Cek update URL server saat listener pertama kali diinisialisasi
  resolveServerUrlFromRemote().catch(() => {});

  return NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      resolveServerUrlFromRemote(true)
        .catch(() => {})
        .finally(() => {
          triggerAutoSyncWithRetry(onSynced);
        });
    }
  });
}

let periodicSyncTimer: any = null;

/**
 * Background worker yang memeriksa antrean offline secara periodik (setiap 4 detik).
 * Jika ada data yang belum tersinkron, langsung berusaha mengirim ke server.
 * Jika antrean kosong, proses ini menghabiskan 0 byte jaringan & <1ms CPU.
 */
export function startPeriodicPendingSync(intervalMs = 4000): void {
  if (periodicSyncTimer) return;

  periodicSyncTimer = setInterval(async () => {
    try {
      const pending = await getPendingSyncItems();
      if (pending.length > 0 && !isSyncingInProgress) {
        await syncPendingDiagnoses();
      }
    } catch {}
  }, intervalMs);
}

