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

type VideoTourPlugin = {
  pickVideo(): Promise<PickResult>;
  prepareTour(options: { path: string }): Promise<{ videoPath: string; thumbnailPath: string; report: TourReport }>;
};

const VideoTour = registerPlugin<VideoTourPlugin>("VideoTour");

/** Tours are recorded and prepared in the iOS app, where the native plugin exists. */
export const canAddTour = () => Capacitor.getPlatform() === "ios";

export const pickTourVideo = () => VideoTour.pickVideo();

/** Compresses the picked video, uploads it and its thumbnail, and attaches them to the listing. */
export async function uploadTour(listingId: string, pickedPath: string, onStep?: (step: string) => void): Promise<string> {
  if (!supabase) throw new Error("Uploads aren't available right now.");
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Please sign in.");

  onStep?.("Compressing…");
  const prepared = await VideoTour.prepareTour({ path: pickedPath });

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
  return bucket.getPublicUrl(videoPath).data.publicUrl;
}

/** Public URL of a stored tour file. */
export function tourUrl(path: string | null | undefined): string | null {
  if (!path || !supabase) return null;
  return supabase.storage.from("listing-tours").getPublicUrl(path).data.publicUrl;
}
