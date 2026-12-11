import React, { useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BOOKLETS,
  computeAutoBlockDimensions,
  DIGITS,
  getEffectiveBubbleParams,
  getPaperDimensions,
  KagitBoyutu,
  OPTIONS,
  OptikBlok,
  OptikBlokTip,
  OptikFieldKey,
  SayfaYonu,
  TURKISH_ALPHABET,
} from '../types/optik';

interface Props {
  kagitBoyutu: KagitBoyutu;
  sayfaYonu?: SayfaYonu;
  onChangeSayfaYonu?: (dir: SayfaYonu) => void;
  secenekSayisi: 4 | 5;
  balonCapMm: number;
  yatayBoslukMm: number;
  duseyBoslukMm: number;
  onChangeBubbleMetrics: (patch: {
    balonCapMm?: number;
    yatayBoslukMm?: number;
    duseyBoslukMm?: number;
  }) => void;
  bloklar: OptikBlok[];
  onChange: (next: OptikBlok[]) => void;
  onValidationChange?: (hasError: boolean) => void;
}

const FIELD_PRESETS: { key: OptikFieldKey; label: string; tur: 'harf' | 'rakam' | 'kitapcik'; uzunluk: number }[] = [
  { key: 'ad', label: 'Ad', tur: 'harf', uzunluk: 10 },
  { key: 'soyad', label: 'Soyad', tur: 'harf', uzunluk: 10 },
  { key: 'numara', label: 'Öğrenci No', tur: 'rakam', uzunluk: 6 },
  { key: 'tc', label: 'T.C. Kimlik', tur: 'rakam', uzunluk: 11 },
  { key: 'sinif', label: 'Sınıf / Şube', tur: 'rakam', uzunluk: 2 },
  { key: 'kitapcik', label: 'Kitapçık', tur: 'kitapcik', uzunluk: 1 },
];

const BLOCK_COLORS: Record<OptikBlokTip, { bg: string; border: string; badge: string }> = {
  alan: { bg: 'rgba(219, 234, 254, 0.72)', border: '#2563eb', badge: '#1e40af' },
  soru: { bg: 'rgba(220, 252, 231, 0.72)', border: '#16a34a', badge: '#166534' },
  metin: { bg: 'rgba(241, 245, 249, 0.85)', border: '#475569', badge: '#334155' },
  ogrenci: { bg: 'rgba(254, 243, 199, 0.78)', border: '#d97706', badge: '#92400e' },
  qr: { bg: 'rgba(243, 232, 255, 0.80)', border: '#7c3aed', badge: '#6d28d9' },
};

function blocksOverlap(a: OptikBlok, b: OptikBlok): boolean {
  if (a.id === b.id) return false;
  const pad = 0.002;
  return !(
    a.x + a.w - pad <= b.x ||
    b.x + b.w - pad <= a.x ||
    a.y + a.h - pad <= b.y ||
    b.y + b.h - pad <= a.y
  );
}

const BlockBubblePreview = React.memo(function BlockBubblePreview({
  tip,
  label,
  fieldKey,
  tur,
  uzunluk,
  soruSayisi,
  baslangicNo,
  secenekSayisi,
  metin,
  canvasW,
  canvasH,
  wMm,
  hMm,
  capMm,
  yatayMm,
  duseyMm,
  badgeColor,
}: {
  tip: OptikBlokTip;
  label: string;
  fieldKey?: OptikFieldKey;
  tur?: 'harf' | 'rakam' | 'kitapcik';
  uzunluk?: number;
  soruSayisi?: number;
  baslangicNo?: number;
  secenekSayisi?: 4 | 5;
  metin?: string;
  canvasW: number;
  canvasH: number;
  wMm: number;
  hMm: number;
  capMm: number;
  yatayMm: number;
  duseyMm: number;
  badgeColor: string;
}) {
  const pxPerMmX = Math.max(0.5, canvasW / wMm);
  const pxPerMmY = Math.max(0.5, canvasH / hMm);
  const diam = Math.max(2, capMm * pxPerMmX);
  const stepXPx = (capMm + yatayMm) * pxPerMmX;
  const stepYPx = (capMm + duseyMm) * pxPerMmY;
  const headerPx = Math.max(9, 5.0 * pxPerMmY);
  const writeBoxPx = Math.max(6, 5.5 * pxPerMmY);
  const padXPx = 1.5 * pxPerMmX;
  const numColPx = 6.5 * pxPerMmX;

  if (tip === 'alan') {
    const charset = tur === 'rakam' ? DIGITS : tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET;
    const cols = Math.max(1, uzunluk || 1);
    const showChar = diam >= 8;
    const showWriteBox = fieldKey !== 'kitapcik' && tur !== 'kitapcik';

    return (
      <View pointerEvents="none" style={{ flex: 1, overflow: 'hidden' }}>
        <View style={[styles.blkHeaderStrip, { height: headerPx }]}>
          <Text style={[styles.blkTitle, { color: badgeColor }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
        {showWriteBox && (
          <View style={{ flexDirection: 'row', paddingHorizontal: padXPx, height: writeBoxPx }}>
            {Array.from({ length: cols }).map((_, c) => (
              <View
                key={c}
                style={{
                  width: stepXPx,
                  height: writeBoxPx,
                  backgroundColor: '#ffffff',
                  borderWidth: 0.6,
                  borderColor: '#64748b',
                }}
              />
            ))}
          </View>
        )}
        <View style={{ paddingHorizontal: padXPx }}>
          {charset.map((ch, r) => (
            <View key={r} style={{ flexDirection: 'row', height: stepYPx, alignItems: 'center' }}>
              {Array.from({ length: cols }).map((_, c) => (
                <View key={c} style={{ width: stepXPx, alignItems: 'center', justifyContent: 'center' }}>
                  <View
                    style={{
                      width: diam,
                      height: diam,
                      borderRadius: diam / 2,
                      borderWidth: diam >= 6 ? 1 : 0.6,
                      borderColor: '#1e293b',
                      backgroundColor: '#ffffff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {showChar && (
                      <Text style={{ fontSize: Math.max(5.5, diam * 0.58), color: '#334155', lineHeight: diam * 0.9 }}>
                        {ch}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (tip === 'soru') {
    const qCount = Math.max(1, soruSayisi || 10);
    const optCount = Math.min(5, Math.max(4, secenekSayisi || 5));
    const startNo = Math.max(1, baslangicNo || 1);
    const showChar = diam >= 8;
    const showNo = stepYPx >= 6;

    return (
      <View pointerEvents="none" style={{ flex: 1, overflow: 'hidden' }}>
        <View style={[styles.blkHeaderStrip, { height: headerPx }]}>
          <Text style={[styles.blkTitle, { color: badgeColor }]} numberOfLines={1}>
            {label} ({qCount}S)
          </Text>
        </View>
        <View>
          {Array.from({ length: qCount }).map((_, q) => (
            <View key={q} style={{ flexDirection: 'row', alignItems: 'center', height: stepYPx }}>
              <View style={{ width: numColPx, alignItems: 'flex-end', paddingRight: 2 }}>
                {showNo && (
                  <Text style={{ fontSize: Math.min(8.5, Math.max(5.5, stepYPx * 0.68)), fontWeight: '700', color: '#0f172a' }}>
                    {startNo + q}
                  </Text>
                )}
              </View>
              {OPTIONS.slice(0, optCount).map((opt) => (
                <View key={opt} style={{ width: stepXPx, alignItems: 'center', justifyContent: 'center' }}>
                  <View
                    style={{
                      width: diam,
                      height: diam,
                      borderRadius: diam / 2,
                      borderWidth: diam >= 6 ? 1 : 0.6,
                      borderColor: '#0f172a',
                      backgroundColor: '#ffffff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {showChar && (
                      <Text style={{ fontSize: Math.max(5.5, diam * 0.58), color: '#334155', lineHeight: diam * 0.9 }}>
                        {opt}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="none" style={{ flex: 1, padding: 3, overflow: 'hidden' }}>
      <Text style={[styles.blkTitle, { color: badgeColor }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.blkSub} numberOfLines={2}>
        {tip === 'metin' ? metin || 'Başlık / Açıklama' : tip === 'ogrenci' ? 'Excel Ad/Soyad/No' : 'QR'}
      </Text>
    </View>
  );
});

export function OptikDesignerCanvas({
  kagitBoyutu,
  sayfaYonu,
  onChangeSayfaYonu,
  secenekSayisi,
  balonCapMm,
  yatayBoslukMm,
  duseyBoslukMm,
  onChangeBubbleMetrics,
  bloklar,
  onChange,
  onValidationChange,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(bloklar[0]?.id || null);
  const [canvasSize, setCanvasSize] = useState({ w: 380, h: 537 });
  const dragStateRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const dims = getPaperDimensions(kagitBoyutu, sayfaYonu);
  const aspectRatio = dims.wMm / dims.hMm;
  const bubbleParams = getEffectiveBubbleParams({ balonCapMm, yatayBoslukMm, duseyBoslukMm });

  const selectedBlock = useMemo(
    () => bloklar.find((b) => b.id === selectedId) || null,
    [bloklar, selectedId]
  );

  const overlappingIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < bloklar.length; i++) {
      const b = bloklar[i];
      if (b.x < 0.005 || b.y < 0.005 || b.x + b.w > 0.995 || b.y + b.h > 0.995) {
        set.add(b.id);
      }
      for (let j = i + 1; j < bloklar.length; j++) {
        if (blocksOverlap(bloklar[i], bloklar[j])) {
          set.add(bloklar[i].id);
          set.add(bloklar[j].id);
        }
      }
    }
    return set;
  }, [bloklar]);

  React.useEffect(() => {
    onValidationChange?.(overlappingIds.size > 0);
  }, [overlappingIds, onValidationChange]);

  const updateBlock = (id: string, patch: Partial<OptikBlok>) => {
    onChange(
      bloklar.map((b) => {
        if (b.id !== id) return b;
        const merged = { ...b, ...patch };
        if (merged.tip === 'alan' || merged.tip === 'soru') {
          const auto = computeAutoBlockDimensions(merged, {
            kagitBoyutu,
            sayfaYonu,
            secenekSayisi,
            balonCapMm: bubbleParams.capMm,
            yatayBoslukMm: bubbleParams.yatayMm,
            duseyBoslukMm: bubbleParams.duseyMm,
          });
          return {
            ...merged,
            w: auto.w,
            h: auto.h,
            x: Number(Math.max(0.01, Math.min(0.99 - auto.w, merged.x)).toFixed(4)),
            y: Number(Math.max(0.01, Math.min(0.99 - auto.h, merged.y)).toFixed(4)),
          };
        }
        return merged;
      })
    );
  };

  const addBlock = (tip: OptikBlokTip) => {
    const id = `blk_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    let newBlk: OptikBlok;
    if (tip === 'alan') {
      newBlk = {
        id,
        tip: 'alan',
        x: 0.04,
        y: 0.10,
        w: 0.24,
        h: 0.32,
        label: 'Yeni Alan',
        fieldKey: 'numara',
        tur: 'rakam',
        uzunluk: 6,
      };
    } else if (tip === 'soru') {
      newBlk = {
        id,
        tip: 'soru',
        x: 0.04,
        y: 0.46,
        w: 0.23,
        h: 0.48,
        label: 'Yeni Bölüm',
        soruSayisi: 20,
        baslangicNo: 1,
        secenekSayisi: secenekSayisi,
      };
    } else if (tip === 'metin') {
      newBlk = {
        id,
        tip: 'metin',
        x: 0.04,
        y: 0.02,
        w: 0.60,
        h: 0.06,
        label: 'Metin',
        metin: 'Okul Adı / Sınav Açıklaması',
      };
    } else if (tip === 'ogrenci') {
      newBlk = {
        id,
        tip: 'ogrenci',
        x: 0.04,
        y: 0.09,
        w: 0.56,
        h: 0.12,
        label: 'Öğrenci Bilgi Kutusu',
      };
    } else {
      newBlk = {
        id,
        tip: 'qr',
        x: 0.82,
        y: 0.02,
        w: 0.14,
        h: 0.11,
        label: 'QR Kod',
      };
    }
    if (newBlk.tip === 'alan' || newBlk.tip === 'soru') {
      const auto = computeAutoBlockDimensions(newBlk, {
        kagitBoyutu,
        sayfaYonu,
        secenekSayisi,
        balonCapMm: bubbleParams.capMm,
        yatayBoslukMm: bubbleParams.yatayMm,
        duseyBoslukMm: bubbleParams.duseyMm,
      });
      newBlk.w = auto.w;
      newBlk.h = auto.h;
    }
    onChange([...bloklar, newBlk]);
    setSelectedId(id);
  };

  const removeSelected = () => {
    if (!selectedBlock) return;
    const next = bloklar.filter((b) => b.id !== selectedBlock.id);
    onChange(next);
    setSelectedId(next[0]?.id || null);
  };

  const startWebPointer = (e: any, blk: OptikBlok, mode: 'move' | 'resize') => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      setSelectedId(blk.id);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(blk.id);

    const clientX = e.clientX ?? e.nativeEvent?.pageX ?? 0;
    const clientY = e.clientY ?? e.nativeEvent?.pageY ?? 0;

    dragStateRef.current = {
      id: blk.id,
      mode,
      startX: clientX,
      startY: clientY,
      origX: blk.x,
      origY: blk.y,
      origW: blk.w,
      origH: blk.h,
    };

    const snap = (v: number) => Math.round(v * 200) / 200; // 0.5% hassasiyetle hizalama

    const onMove = (ev: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || canvasSize.w <= 0 || canvasSize.h <= 0) return;
      const dx = (ev.clientX - st.startX) / canvasSize.w;
      const dy = (ev.clientY - st.startY) / canvasSize.h;

      if (st.mode === 'move') {
        const nx = Math.max(0.01, Math.min(0.99 - st.origW, snap(st.origX + dx)));
        const ny = Math.max(0.01, Math.min(0.99 - st.origH, snap(st.origY + dy)));
        updateBlock(st.id, { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) });
      } else {
        const nw = Math.max(0.05, Math.min(0.99 - st.origX, snap(st.origW + dx)));
        const nh = Math.max(0.04, Math.min(0.99 - st.origY, snap(st.origH + dy)));
        updateBlock(st.id, { w: Number(nw.toFixed(3)), h: Number(nh.toFixed(3)) });
      }
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <View style={styles.wrapper}>
      {/* Üst Öğe Ekleme Çubuğu */}
      <View style={styles.toolbar}>
        <TouchableOpacity style={styles.addChip} onPress={() => addBlock('alan')}>
          <Ionicons name="grid-outline" size={14} color="#1e40af" />
          <Text style={styles.addChipText}>+ Bilgi Alanı</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addChip} onPress={() => addBlock('soru')}>
          <Ionicons name="list-outline" size={14} color="#166534" />
          <Text style={[styles.addChipText, { color: '#166534' }]}>+ Soru Bloğu</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addChip} onPress={() => addBlock('metin')}>
          <Ionicons name="text-outline" size={14} color="#334155" />
          <Text style={[styles.addChipText, { color: '#334155' }]}>+ Metin Kutusu</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addChip} onPress={() => addBlock('ogrenci')}>
          <Ionicons name="person-outline" size={14} color="#92400e" />
          <Text style={[styles.addChipText, { color: '#92400e' }]}>+ Öğrenci Kutusu</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addChip} onPress={() => addBlock('qr')}>
          <Ionicons name="qr-code-outline" size={14} color="#6d28d9" />
          <Text style={[styles.addChipText, { color: '#6d28d9' }]}>+ QR Kod</Text>
        </TouchableOpacity>
        {onChangeSayfaYonu && (
          <View style={styles.orientWrap}>
            {(
              [
                { k: 'dikey', l: 'Dikey', icon: 'document-outline' },
                { k: 'yatay', l: 'Yatay', icon: 'albums-outline' },
              ] as const
            ).map((o) => {
              const active = dims.sayfaYonu === o.k;
              return (
                <TouchableOpacity
                  key={o.k}
                  style={[styles.orientChip, active && styles.orientChipActive]}
                  onPress={() => onChangeSayfaYonu(o.k)}
                >
                  <Ionicons name={o.icon} size={13} color={active ? '#fff' : '#334155'} />
                  <Text style={[styles.orientText, active && styles.orientTextActive]}>{o.l}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Global Baloncuk Çapı & Boşluk Ayarları (Tüm Form İçin Ortak) */}
      <View style={styles.metricsBar}>
        <View style={styles.metricItem}>
          <Text style={styles.metricLabel}>Balon Çapı (Ø)</Text>
          <View style={styles.metricCtrl}>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  balonCapMm: Number(Math.max(2.0, bubbleParams.capMm - 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>-</Text>
            </TouchableOpacity>
            <Text style={styles.metricVal}>{bubbleParams.capMm.toFixed(1)} mm</Text>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  balonCapMm: Number(Math.min(7.0, bubbleParams.capMm + 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.metricItem}>
          <Text style={styles.metricLabel}>Yatay Boşluk</Text>
          <View style={styles.metricCtrl}>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  yatayBoslukMm: Number(Math.max(0.2, bubbleParams.yatayMm - 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>-</Text>
            </TouchableOpacity>
            <Text style={styles.metricVal}>{bubbleParams.yatayMm.toFixed(1)} mm</Text>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  yatayBoslukMm: Number(Math.min(5.0, bubbleParams.yatayMm + 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.metricItem}>
          <Text style={styles.metricLabel}>Düşey Boşluk</Text>
          <View style={styles.metricCtrl}>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  duseyBoslukMm: Number(Math.max(0.2, bubbleParams.duseyMm - 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>-</Text>
            </TouchableOpacity>
            <Text style={styles.metricVal}>{bubbleParams.duseyMm.toFixed(1)} mm</Text>
            <TouchableOpacity
              style={styles.miniBtn}
              onPress={() =>
                onChangeBubbleMetrics({
                  duseyBoslukMm: Number(Math.min(5.0, bubbleParams.duseyMm + 0.2).toFixed(1)),
                })
              }
            >
              <Text style={styles.miniBtnTxt}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.splitRow}>
        {/* Sol: İnteraktif Sayfa Tuvali */}
        <View style={styles.canvasCol}>
          <View
            style={[styles.pageCanvas, { aspectRatio }]}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) setCanvasSize({ w: width, h: height });
            }}
          >
            {/* 4 Köşe Hizalama Kareleri */}
            <View style={[styles.fiducial, { top: 6, left: 6, width: 12, height: 12 }]} />
            <View style={[styles.fiducial, { top: 6, right: 6, width: 9, height: 9 }]} />
            <View style={[styles.fiducial, { bottom: 6, left: 6, width: 9, height: 9 }]} />
            <View style={[styles.fiducial, { bottom: 6, right: 6, width: 9, height: 9 }]} />

            {bloklar.map((blk) => {
              const isSel = blk.id === selectedId;
              const isOver = overlappingIds.has(blk.id);
              const palette = BLOCK_COLORS[blk.tip];
              return (
                <View
                  key={blk.id}
                  // @ts-ignore web pointer events
                  onPointerDown={(e: any) => startWebPointer(e, blk, 'move')}
                  style={[
                    styles.blockBox,
                    {
                      left: `${blk.x * 100}%`,
                      top: `${blk.y * 100}%`,
                      width: `${blk.w * 100}%`,
                      height: `${blk.h * 100}%`,
                      backgroundColor: palette.bg,
                      borderColor: isOver ? '#dc2626' : isSel ? '#0f172a' : palette.border,
                      borderWidth: isSel || isOver ? 2 : 1,
                      borderStyle: isOver ? 'dashed' : 'solid',
                      zIndex: isSel ? 20 : 10,
                    },
                  ]}
                >
                  <TouchableOpacity
                    activeOpacity={0.9}
                    style={{ flex: 1, overflow: 'hidden' }}
                    onPress={() => setSelectedId(blk.id)}
                  >
                    <BlockBubblePreview
                      tip={blk.tip}
                      label={blk.label}
                      fieldKey={blk.fieldKey}
                      tur={blk.tur}
                      uzunluk={blk.uzunluk}
                      soruSayisi={blk.soruSayisi}
                      baslangicNo={blk.baslangicNo}
                      secenekSayisi={blk.secenekSayisi}
                      metin={blk.metin}
                      canvasW={canvasSize.w}
                      canvasH={canvasSize.h}
                      wMm={dims.wMm}
                      hMm={dims.hMm}
                      capMm={bubbleParams.capMm}
                      yatayMm={bubbleParams.yatayMm}
                      duseyMm={bubbleParams.duseyMm}
                      badgeColor={palette.badge}
                    />
                  </TouchableOpacity>

                  {/* Sağ-alt köşe boyutlandırma tutamacı (yalnızca metin/ogrenci/qr serbest kutularında) */}
                  {isSel && blk.tip !== 'alan' && blk.tip !== 'soru' && (
                    <View
                      // @ts-ignore web pointer events
                      onPointerDown={(e: any) => startWebPointer(e, blk, 'resize')}
                      style={styles.resizeHandle}
                    >
                      <Ionicons name="resize" size={11} color="#fff" />
                    </View>
                  )}

                  {isSel && (
                    <TouchableOpacity
                      onPress={removeSelected}
                      style={{
                        position: 'absolute',
                        top: -10,
                        right: -10,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: '#dc2626',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 1.5,
                        borderColor: '#fff',
                        zIndex: 20,
                      }}
                    >
                      <Ionicons name="trash-outline" size={12} color="#fff" />
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
          {overlappingIds.size > 0 && (
            <Text style={styles.overlapWarn}>
              Kırmızı kesikli kutular çakışıyor — sürükleyip ayırın.
            </Text>
          )}
        </View>

        {/* Sağ: Seçili Öğe Özellikleri Paneli */}
        <View style={styles.propsCol}>
          {!selectedBlock ? (
            <Text style={styles.emptyProps}>Düzenlemek için sayfadaki bir öğeye tıklayın.</Text>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={styles.propsHeader}>
                <Text style={styles.propsTitle}>Öğe Özellikleri ({selectedBlock.tip.toUpperCase()})</Text>
                <TouchableOpacity
                  onPress={removeSelected}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: '#fef2f2',
                    borderWidth: 1,
                    borderColor: '#fecaca',
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                  }}
                >
                  <Ionicons name="trash-outline" size={16} color="#dc2626" />
                  <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>Sil</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.pLabel}>Başlık / Etiket</Text>
              <TextInput
                style={styles.pInput}
                value={selectedBlock.label}
                onChangeText={(v) => updateBlock(selectedBlock.id, { label: v })}
              />

              {selectedBlock.tip === 'alan' && (
                <>
                  <Text style={styles.pLabel}>Alan İçeriği (Dropdown)</Text>
                  <View style={styles.dropRow}>
                    {FIELD_PRESETS.map((fp) => (
                      <TouchableOpacity
                        key={fp.key}
                        style={[
                          styles.dropChip,
                          selectedBlock.fieldKey === fp.key && styles.dropChipActive,
                        ]}
                        onPress={() =>
                          updateBlock(selectedBlock.id, {
                            fieldKey: fp.key,
                            label: fp.label,
                            tur: fp.tur,
                            uzunluk: fp.uzunluk,
                          })
                        }
                      >
                        <Text
                          style={[
                            styles.dropChipText,
                            selectedBlock.fieldKey === fp.key && styles.dropChipTextActive,
                          ]}
                        >
                          {fp.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.pLabel}>Karakter Tipi</Text>
                  <View style={styles.dropRow}>
                    {(
                      [
                        { k: 'harf', l: 'Harf (A-Z)' },
                        { k: 'rakam', l: 'Rakam (0-9)' },
                        { k: 'kitapcik', l: 'Şık (A-D)' },
                      ] as const
                    ).map((t) => (
                      <TouchableOpacity
                        key={t.k}
                        style={[
                          styles.dropChip,
                          selectedBlock.tur === t.k && styles.dropChipActive,
                        ]}
                        onPress={() => updateBlock(selectedBlock.id, { tur: t.k })}
                      >
                        <Text
                          style={[
                            styles.dropChipText,
                            selectedBlock.tur === t.k && styles.dropChipTextActive,
                          ]}
                        >
                          {t.l}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.pLabel}>Hane / Sütun Sayısı</Text>
                  <View style={styles.stepRow}>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() =>
                        updateBlock(selectedBlock.id, {
                          uzunluk: Math.max(1, (selectedBlock.uzunluk || 6) - 1),
                        })
                      }
                    >
                      <Text style={styles.stepBtnTxt}>-</Text>
                    </TouchableOpacity>
                    <Text style={styles.stepVal}>{selectedBlock.uzunluk || 6} hane</Text>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() =>
                        updateBlock(selectedBlock.id, {
                          uzunluk: Math.min(20, (selectedBlock.uzunluk || 6) + 1),
                        })
                      }
                    >
                      <Text style={styles.stepBtnTxt}>+</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {selectedBlock.tip === 'soru' && (
                <>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pLabel}>Soru Sayısı</Text>
                      <TextInput
                        style={styles.pInput}
                        keyboardType="numeric"
                        value={String(selectedBlock.soruSayisi || 20)}
                        onChangeText={(v) =>
                          updateBlock(selectedBlock.id, {
                            soruSayisi: Math.max(1, Math.min(60, parseInt(v || '1', 10) || 1)),
                          })
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pLabel}>Başlangıç No</Text>
                      <TextInput
                        style={styles.pInput}
                        keyboardType="numeric"
                        value={String(selectedBlock.baslangicNo || 1)}
                        onChangeText={(v) =>
                          updateBlock(selectedBlock.id, {
                            baslangicNo: Math.max(1, parseInt(v || '1', 10) || 1),
                          })
                        }
                      />
                    </View>
                  </View>

                  <Text style={styles.pLabel}>Şık Sayısı</Text>
                  <View style={styles.dropRow}>
                    {([4, 5] as const).map((cnt) => (
                      <TouchableOpacity
                        key={cnt}
                        style={[
                          styles.dropChip,
                          (selectedBlock.secenekSayisi || 5) === cnt && styles.dropChipActive,
                        ]}
                        onPress={() => updateBlock(selectedBlock.id, { secenekSayisi: cnt })}
                      >
                        <Text
                          style={[
                            styles.dropChipText,
                            (selectedBlock.secenekSayisi || 5) === cnt && styles.dropChipTextActive,
                          ]}
                        >
                          {cnt} Şık
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              {selectedBlock.tip === 'metin' && (
                <>
                  <Text style={styles.pLabel}>Metin İçeriği</Text>
                  <TextInput
                    style={[styles.pInput, { minHeight: 60, textAlignVertical: 'top' }]}
                    multiline
                    value={selectedBlock.metin || ''}
                    onChangeText={(v) => updateBlock(selectedBlock.id, { metin: v })}
                    placeholder="Okul adı veya sınav uyarısı..."
                  />
                </>
              )}

              {/* Konum ve Boyut Hassas Ayarı */}
              <Text style={styles.pLabel}>
                {selectedBlock.tip === 'alan' || selectedBlock.tip === 'soru'
                  ? 'Konum (%) — Boyut Balon Çapından Otomatik Hesaplanır'
                  : 'Konum & Boyut (%)'}
              </Text>
              <View style={styles.geomGrid}>
                {(selectedBlock.tip === 'alan' || selectedBlock.tip === 'soru'
                  ? ([
                      { k: 'x', l: 'Sol X' },
                      { k: 'y', l: 'Üst Y' },
                    ] as const)
                  : ([
                      { k: 'x', l: 'Sol X' },
                      { k: 'y', l: 'Üst Y' },
                      { k: 'w', l: 'Genişlik' },
                      { k: 'h', l: 'Yükseklik' },
                    ] as const)
                ).map((g) => (
                  <View key={g.k} style={styles.geomCell}>
                    <Text style={{ fontSize: 10, color: '#64748b' }}>{g.l}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <TouchableOpacity
                        style={styles.miniBtn}
                        onPress={() =>
                          updateBlock(selectedBlock.id, {
                            [g.k]: Number(Math.max(0.01, selectedBlock[g.k] - 0.02).toFixed(3)),
                          })
                        }
                      >
                        <Text style={styles.miniBtnTxt}>-</Text>
                      </TouchableOpacity>
                      <Text style={{ fontSize: 11, fontWeight: '700', minWidth: 28, textAlign: 'center' }}>
                        {Math.round(selectedBlock[g.k] * 100)}
                      </Text>
                      <TouchableOpacity
                        style={styles.miniBtn}
                        onPress={() =>
                          updateBlock(selectedBlock.id, {
                            [g.k]: Number(Math.min(0.96, selectedBlock[g.k] + 0.02).toFixed(3)),
                          })
                        }
                      >
                        <Text style={styles.miniBtnTxt}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 10 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  addChipText: { fontSize: 11, fontWeight: '700', color: '#1e40af' },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  canvasCol: { flex: 1.2, minWidth: 280 },
  propsCol: {
    flex: 1,
    minWidth: 240,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
  },
  pageCanvas: {
    width: '100%',
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#94a3b8',
    borderRadius: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  fiducial: { position: 'absolute', backgroundColor: '#000', zIndex: 5 },
  blockBox: {
    position: 'absolute',
    borderRadius: 4,
    // @ts-ignore web cursor
    cursor: Platform.OS === 'web' ? 'move' : undefined,
  },
  blkHeaderStrip: {
    paddingHorizontal: 3,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(100,116,139,0.35)',
  },
  blkTitle: { fontSize: 9, fontWeight: '800' },
  blkSub: { fontSize: 8.5, color: '#334155', marginTop: 1 },
  orientWrap: {
    flexDirection: 'row',
    backgroundColor: '#e2e8f0',
    borderRadius: 8,
    padding: 2,
    gap: 2,
    marginLeft: 'auto',
  },
  orientChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  orientChipActive: { backgroundColor: '#1e3a8a' },
  orientText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  orientTextActive: { color: '#fff' },
  metricsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 10,
    padding: 8,
  },
  metricItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricLabel: { fontSize: 11, fontWeight: '700', color: '#1e3a8a' },
  metricCtrl: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metricVal: { fontSize: 11, fontWeight: '800', color: '#0f172a', minWidth: 46, textAlign: 'center' },
  resizeHandle: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 18,
    height: 18,
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    // @ts-ignore web cursor
    cursor: Platform.OS === 'web' ? 'nwse-resize' : undefined,
  },
  overlapWarn: { color: '#dc2626', fontSize: 11, fontWeight: '700', marginTop: 6 },
  emptyProps: { fontSize: 12, color: '#64748b', textAlign: 'center', paddingVertical: 20 },
  propsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  propsTitle: { fontSize: 13, fontWeight: '800', color: '#0f172a' },
  pLabel: { fontSize: 11, fontWeight: '700', color: '#475569' },
  pInput: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
  },
  dropRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dropChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  dropChipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  dropChipText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  dropChipTextActive: { color: '#fff' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnTxt: { fontSize: 15, fontWeight: '800' },
  stepVal: { fontSize: 12, fontWeight: '700', minWidth: 55, textAlign: 'center' },
  geomGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  geomCell: {
    width: '47%',
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 6,
    gap: 3,
  },
  miniBtn: {
    width: 22,
    height: 22,
    borderRadius: 5,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBtnTxt: { fontSize: 13, fontWeight: '800' },
});
