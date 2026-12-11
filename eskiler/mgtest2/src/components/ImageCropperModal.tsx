import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  visible: boolean;
  imageUri: string | null;
  onClose: () => void;
  onCropped: (dataUrl: string) => void;
}

export function ImageCropperModal({ visible, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.text}>Mobil cihazda görsel seçerken sistem kırpma ekranı otomatik açılır.</Text>
          <TouchableOpacity style={styles.btn} onPress={onClose}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Tamam</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 20, alignItems: 'center' },
  text: { fontSize: 14, color: '#334155', textAlign: 'center' },
  btn: { marginTop: 14, backgroundColor: '#2563eb', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
});

