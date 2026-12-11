import { Alert, Platform } from 'react-native';

export function confirmAction(title: string, message: string, onConfirm: () => void | Promise<void>): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) {
      void onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: 'İptal', style: 'cancel' },
    {
      text: 'Onayla',
      style: 'destructive',
      onPress: () => {
        void onConfirm();
      },
    },
  ]);
}

