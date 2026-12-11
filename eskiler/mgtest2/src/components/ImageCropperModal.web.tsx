import React, { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface Props {
  visible: boolean;
  imageUri: string | null;
  onClose: () => void;
  onCropped: (dataUrl: string) => void;
}

declare global {
  interface Window {
    Cropper?: any;
  }
}

export async function ensureCropperJsLoaded(): Promise<any> {
  if (window.Cropper) return window.Cropper;
  if (!document.getElementById('mgtest-cropper-css')) {
    const link = document.createElement('link');
    link.id = 'mgtest-cropper-css';
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.css';
    document.head.appendChild(link);
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.getElementById('mgtest-cropper-js');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return;
    }
    const script = document.createElement('script');
    script.id = 'mgtest-cropper-js';
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Cropper.js yüklenemedi.'));
    document.head.appendChild(script);
  });
  return window.Cropper;
}

export function ImageCropperModal({ visible, imageUri, onClose, onCropped }: Props) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cropperRef = useRef<any>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!visible || !imageUri) return;
    let cancelled = false;
    setReady(false);

    (async () => {
      const CropperCtor = await ensureCropperJsLoaded();
      if (cancelled || !imgRef.current) return;
      if (cropperRef.current) {
        cropperRef.current.destroy();
        cropperRef.current = null;
      }
      cropperRef.current = new CropperCtor(imgRef.current, {
        viewMode: 1,
        autoCropArea: 0.9,
        responsive: true,
        background: false,
        ready() {
          if (!cancelled) setReady(true);
        },
      });
    })();

    return () => {
      cancelled = true;
      if (cropperRef.current) {
        cropperRef.current.destroy();
        cropperRef.current = null;
      }
    };
  }, [visible, imageUri]);

  const handleApply = () => {
    if (!cropperRef.current) return;
    const canvas = cropperRef.current.getCroppedCanvas({ fillColor: '#ffffff' });
    if (canvas) {
      onCropped(canvas.toDataURL('image/jpeg', 0.92));
    }
    onClose();
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Görsel Kırpma Editörü</Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.stage}>
          {imageUri && (
            <img
              ref={imgRef}
              src={imageUri}
              alt="Kırpılacak görsel"
              style={{ maxWidth: '100%', maxHeight: '70vh', display: 'block' }}
            />
          )}
        </View>

        <View style={styles.toolbar}>
          <TouchableOpacity style={styles.toolBtn} onPress={() => cropperRef.current?.zoom(0.1)}>
            <Ionicons name="add-circle-outline" size={20} color="#1e3a8a" />
            <Text style={styles.toolText}>Yakınlaş</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolBtn} onPress={() => cropperRef.current?.zoom(-0.1)}>
            <Ionicons name="remove-circle-outline" size={20} color="#1e3a8a" />
            <Text style={styles.toolText}>Uzaklaş</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolBtn} onPress={() => cropperRef.current?.rotate(-90)}>
            <Ionicons name="refresh-outline" size={20} color="#1e3a8a" />
            <Text style={styles.toolText}>Sola Döndür</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolBtn} onPress={() => cropperRef.current?.rotate(90)}>
            <Ionicons name="reload-outline" size={20} color="#1e3a8a" />
            <Text style={styles.toolText}>Sağa Döndür</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolBtn} onPress={() => cropperRef.current?.reset()}>
            <Ionicons name="contract-outline" size={20} color="#64748b" />
            <Text style={styles.toolText}>Sıfırla</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.applyBtn, !ready && { opacity: 0.6 }]}
            disabled={!ready}
            onPress={handleApply}
          >
            <Ionicons name="crop" size={18} color="#fff" />
            <Text style={styles.applyText}>Kırp ve Uygula</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f172a' },
  header: {
    backgroundColor: '#1e3a8a',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { color: '#fff', fontSize: 17, fontWeight: '700' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 12,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#eff6ff',
  },
  toolText: { fontSize: 12, fontWeight: '700', color: '#1e3a8a' },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#16a34a',
  },
  applyText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});

