import { BankaDetay } from '../types/models';

export function getMgDirectory(): string {
  return '';
}

export async function ensureMgDirectory(): Promise<void> {}

export async function createNativeMgFile(_bankId: string, _bankaAdi: string): Promise<void> {}

export async function syncNativeMgFile(_detail: BankaDetay): Promise<void> {}

export async function readNativeMgFile(
  _bankId: string,
  _fileName: string,
  _baseTitle: string,
  _sourceUri: string
): Promise<BankaDetay> {
  throw new Error('Web ortamında yalnızca JSON/.mg.json içe aktarma desteklenmektedir.');
}

