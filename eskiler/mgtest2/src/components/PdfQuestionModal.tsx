import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Ders, Kazanim, Konu, Soru, ZorlukSeviye } from '../types/models';

interface Props {
  visible: boolean;
  dersler: Ders[];
  konular: Konu[];
  kazanimlar: Kazanim[];
  onClose: () => void;
  onCropSingle: (imageDataUrl: string, meta: { dersId: number; konuId: number; kazanimId: number; kaynak: string; zorlukSeviye: ZorlukSeviye }) => void;
  onAddBatchQuestion: (soru: Omit<Soru, 'id' | 'sira' | 'tarihOlusturma'>) => Promise<void>;
}

export function PdfQuestionModal({ visible, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Ionicons name="document-text-outline" size={40} color="#2563eb" />
          <Text style={styles.title}>PDF'ten Soru Kırpma</Text>
          <Text style={styles.desc}>
            Etkileşimli PDF sayfasından tekli ve seri soru kırpma özelliği Web sürümünde (tarayıcıda) doğrudan kullanılabilir. Mobil cihazda kamera veya galeriden kırparak soru ekleyebilirsiniz.
          </Text>
          <TouchableOpacity style={styles.btn} onPress={onClose}>
            <Text style={styles.btnText}>Tamam</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 20, alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '700', color: '#0f172a', marginTop: 10 },
  desc: { fontSize: 13, color: '#475569', textAlign: 'center', marginTop: 8, lineHeight: 19 },
  btn: { marginTop: 16, backgroundColor: '#2563eb', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10 },
  btnText: { color: '#fff', fontWeight: '700' },
});

