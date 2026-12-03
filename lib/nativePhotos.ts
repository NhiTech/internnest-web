import { Capacitor, registerPlugin } from "@capacitor/core";

// Listing photos picked and prepared natively in the iOS app (ios/App/App/ListingPhotosPlugin.swift, built on
// ListingMediaKit): HEIC or any format becomes an upright sRGB JPEG, at most 2048 px, with the GPS location and other
// metadata removed. Elsewhere the browser version in lib/listings.ts (preparePhoto) does the same with a canvas.

type Check = { severity: "blocker" | "tip"; message: string };
type NativePhoto = {
  index: number; path?: string; width?: number; height?: number; fileSizeBytes?: number;
  checks?: Check[]; uploadable?: boolean; error?: string;
};
type ListingPhotosPlugin = {
  pickPhotos(options: { limit: number }): Promise<{ photos: NativePhoto[] }>;
  discard(options: { paths: string[] }): Promise<void>;
};

const ListingPhotos = registerPlugin<ListingPhotosPlugin>("ListingPhotos");

export const canPickNativePhotos = () => Capacitor.getPlatform() === "ios";

export type PickedPhotos = {
  /** Prepared JPEGs, ready to upload as they are, in the order they were tapped. */
  files: File[];
  /** Local paths of those files, to pass to discardNativePhotos once they're uploaded. */
  paths: string[];
  /** What to tell the poster: photos that can't be used, and tips (dark, blurry) for ones that can. */
  notes: string[];
};

export async function pickNativePhotos(limit: number): Promise<PickedPhotos> {
  const { photos } = await ListingPhotos.pickPhotos({ limit });
  const out: PickedPhotos = { files: [], paths: [], notes: [] };
  try {
    for (const p of photos) {
      const label = `Photo ${p.index + 1}`;
      if (p.error) { out.notes.push(`${label}: ${p.error}`); continue; }
      for (const c of p.checks ?? []) out.notes.push(`${label}: ${c.message}`);
      if (!p.uploadable || !p.path) continue;
      // The web view reads the native file through Capacitor's local file URL.
      const blob = await (await fetch(Capacitor.convertFileSrc(p.path))).blob();
      out.files.push(new File([blob], `photo-${p.index + 1}.jpg`, { type: "image/jpeg" }));
      out.paths.push(p.path);
    }
  } catch (err) {
    // A file couldn't be read: delete every prepared photo from this pick, not just the ones already read.
    await discardNativePhotos(photos.map((p) => p.path).filter((x): x is string => !!x));
    throw err;
  }
  return out;
}

export async function discardNativePhotos(paths: string[]): Promise<void> {
  if (paths.length === 0 || !canPickNativePhotos()) return;
  await ListingPhotos.discard({ paths }).catch(() => undefined);
}
