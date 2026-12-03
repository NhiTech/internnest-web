import { Capacitor, registerPlugin } from "@capacitor/core";
import { supabase } from "@/lib/supabase";

// Video tours for listings. The native iOS plugin (ios/App/App/VideoTourPlugin.swift, built on VideoTourKit) picks,
// checks and compresses the video; this file uploads the result and saves it on the listing.

export type TourCheck = { severity: "blocker" | "tip"; message: string };
export type TourReport = {
  durationSeconds: number; width: number; height: number; frameRate: number;
  codec: string; hasAudio: boolean; fileSizeBytes: number;
};
export type PickResult =
  | { cancelled: true }
  | { cancelled?: false; path: string; report: TourReport; checks: TourCheck[]; uploadable: boolean };

export type PreparedTour = { videoPath: string; thumbnailPath: string; report: TourReport };

type VideoTourPlugin = {
  pickVideo(): Promise<PickResult>;
  prepareTour(options: { path: string }): Promise<PreparedTour>;
  discard(options: { paths: string[] }): Promise<void>;
};

const VideoTour = registerPlugin<VideoTourPlugin>("VideoTour");

/** Tours are recorded and prepared in the iOS app, where the native plugin exists. */
export const canAddTour = () => Capacitor.getPlatform() === "ios";
/** Where we are, so the "add a tour" box can say the right thing (web, iPhone app, or Android app). */
export const platform = () => Capacitor.getPlatform();

export const pickTourVideo = () => VideoTour.pickVideo();

/** Compresses the picked video and makes its thumbnail, on the phone. Do this once; the upload can be retried. */
export const prepareTourVideo = (pickedPath: string) => VideoTour.prepareTour({ path: pickedPath });

/** Deletes local files the plugin made (picked copies, prepared tours). Safe to call with anything. */
export async function discardLocalFiles(paths: (string | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p);
  if (list.length === 0 || !canAddTour()) return;
  await VideoTour.discard({ paths: list }).catch(() => undefined);
}

/**
 * Uploads a prepared tour and its thumbnail and attaches them to the listing, replacing any earlier tour (whose
 * files are then deleted). If it fails, nothing is attached and the prepared files stay, so the upload can be tried
 * again.
 */
export async function uploadPreparedTour(listingId: string, prepared: PreparedTour, onStep?: (step: string) => void): Promise<string> {
  if (!supabase) throw new Error("Uploads aren't available right now.");
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Please sign in.");
  const { data: before } = await supabase.from("listings").select("tour_video, tour_thumbnail").eq("id", listingId).single();

  // The web view reads the native files through Capacitor's local file URL.
  const readFile = async (path: string) => (await fetch(Capacitor.convertFileSrc(path))).blob();
  const folder = `${userId}/${listingId}`;
  const videoPath = `${folder}/tour-${crypto.randomUUID()}.mp4`;
  const thumbPath = `${folder}/tour-${crypto.randomUUID()}.jpg`;

  onStep?.("Uploading…");
  const bucket = supabase.storage.from("listing-tours");
  const v = await bucket.upload(videoPath, await readFile(prepared.videoPath), { contentType: "video/mp4", upsert: false });
  if (v.error) throw new Error(v.error.message);
  const t = await bucket.upload(thumbPath, await readFile(prepared.thumbnailPath), { contentType: "image/jpeg", upsert: false });
  if (t.error) { await bucket.remove([videoPath]); throw new Error(t.error.message); }

  const { error } = await supabase.from("listings").update({ tour_video: videoPath, tour_thumbnail: thumbPath }).eq("id", listingId);
  if (error) { await bucket.remove([videoPath, thumbPath]); throw new Error(error.message); }
  // The old tour's files are no longer used by the listing.
  const old = [before?.tour_video, before?.tour_thumbnail].filter((p): p is string => !!p);
  if (old.length) await bucket.remove(old);
  return bucket.getPublicUrl(videoPath).data.publicUrl;
}

/** Takes the tour off the listing and deletes its files. */
export async function removeTour(listingId: string): Promise<void> {
  if (!supabase) return;
  const { data: before } = await supabase.from("listings").select("tour_video, tour_thumbnail").eq("id", listingId).single();
  const { error } = await supabase.from("listings").update({ tour_video: null, tour_thumbnail: null }).eq("id", listingId);
  if (error) throw new Error(error.message);
  const old = [before?.tour_video, before?.tour_thumbnail].filter((p): p is string => !!p);
  if (old.length) await supabase.storage.from("listing-tours").remove(old);
}

/** Public URL of a stored tour file. */
export function tourUrl(path: string | null | undefined): string | null {
  if (!path || !supabase) return null;
  return supabase.storage.from("listing-tours").getPublicUrl(path).data.publicUrl;
}
