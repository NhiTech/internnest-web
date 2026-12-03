import { supabase } from "@/lib/supabase";

// Listing details, photos, owners' listings and saved listings. Who may read and change what is enforced in Supabase
// (see supabase/migrations/20261129_listing_details.sql and the earlier migrations).

export type ListingRow = {
  id: string; owner_id: string; city_id: string; title: string; neighborhood: string | null; type: string;
  price: number; start_date: string | null; end_date: string | null; lease_type: string | null;
  amenities: string[] | null; poster_type: string | null; status: string; verified: boolean;
  verification_level: number; lat: number | null; lng: number | null; description: string | null;
  photos: string[]; is_available: boolean; tour_video: string | null; tour_thumbnail: string | null;
  created_at: string;
};

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // matches the bucket
/** Longest side of an uploaded photo. Big enough for a full-screen gallery, small enough to load fast. */
const MAX_PHOTO_SIDE = 2048;

export function photoProblem(file: File): string | null {
  if (!PHOTO_TYPES[file.type]) return `${file.name}: use JPG, PNG or WebP.`;
  if (file.size > MAX_PHOTO_BYTES) return `${file.name}: photos must be 8 MB or smaller.`;
  return null;
}

export function photoUrl(path: string): string {
  return supabase ? supabase.storage.from("listing-photos").getPublicUrl(path).data.publicUrl : "";
}

/**
 * Resizes a photo to at most 2048 px and re-encodes it as JPEG in the browser. Drawing onto a canvas keeps only the
 * pixels, so hidden metadata such as the GPS location the phone recorded is dropped, and large phone photos fit the
 * bucket's size limit. If the browser can't decode the file (for example HEIC outside Safari), it's returned unchanged
 * and the normal type and size checks apply.
 */
export async function preparePhoto(file: File): Promise<File> {
  if (typeof createImageBitmap !== "function" || !file.type.startsWith("image/")) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) { bitmap.close(); return file; }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

export type PhotoUploadResult = { saved: number; failed: string[] };

/**
 * Adds photos to a listing after the ones it already has (up to 10 in all), in the order given. Each photo is resized
 * and stripped of metadata first. Photos that can't be used or fail to upload are named in `failed`, not skipped
 * silently.
 */
export async function uploadListingPhotos(listingId: string, files: File[], options: { alreadyPrepared?: boolean } = {}): Promise<PhotoUploadResult> {
  const failed: string[] = [];
  if (!supabase || files.length === 0) return { saved: 0, failed };
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Please sign in.");
  const { data: row, error: readError } = await supabase.from("listings").select("photos").eq("id", listingId).single();
  if (readError) throw new Error(readError.message);
  const existing: string[] = row?.photos ?? [];
  const room = MAX_PHOTOS - existing.length;
  if (room <= 0) return { saved: 0, failed: files.map((f) => `${f.name}: this listing already has ${MAX_PHOTOS} photos.`) };
  for (const f of files.slice(room)) failed.push(`${f.name}: only ${MAX_PHOTOS} photos per listing.`);

  const bucket = supabase.storage.from("listing-photos");
  const paths: string[] = [];
  for (const original of files.slice(0, room)) {
    // Photos prepared natively in the iOS app are final; re-encoding them in the browser would only lose quality.
    const file = options.alreadyPrepared ? original : await preparePhoto(original);
    const problem = photoProblem(file);
    if (problem) { failed.push(problem); continue; }
    const path = `${userId}/${listingId}/${crypto.randomUUID()}.${PHOTO_TYPES[file.type]}`;
    const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false });
    if (error) failed.push(`${original.name}: upload failed.`);
    else paths.push(path);
  }
  if (paths.length === 0) return { saved: 0, failed };
  const { error } = await supabase.from("listings").update({ photos: [...existing, ...paths] }).eq("id", listingId);
  if (error) { await bucket.remove(paths); throw new Error(error.message); }
  return { saved: paths.length, failed };
}

/** Saves a new photo order. The first photo is the cover shown on the listing card. */
export async function reorderListingPhotos(listingId: string, photos: string[]): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from("listings").update({ photos }).eq("id", listingId);
  if (error) throw new Error(error.message);
}

/** Takes a photo off the listing, then deletes the file so it's no longer reachable. */
export async function removeListingPhoto(listingId: string, photos: string[], path: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from("listings").update({ photos: photos.filter((p) => p !== path) }).eq("id", listingId);
  if (error) throw new Error(error.message);
  await supabase.storage.from("listing-photos").remove([path]);
}

export async function getListing(id: string): Promise<ListingRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("listings").select("*").eq("id", id).maybeSingle();
  // A failed request is an error, not a missing listing, so the page can offer "Try again".
  if (error) throw new Error(error.message);
  return (data as ListingRow) ?? null;
}

export async function myListings(): Promise<(ListingRow & { saves: number; conversations: number })[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const [{ data: rows }, { data: stats }] = await Promise.all([
    supabase.from("listings").select("*").eq("owner_id", auth.user.id).order("created_at", { ascending: false }),
    supabase.rpc("my_listing_stats"),
  ]);
  const byId = new Map(((stats ?? []) as { listing_id: string; saves: number; conversations: number }[]).map((s) => [s.listing_id, s]));
  return ((rows ?? []) as ListingRow[]).map((r) => ({ ...r, saves: byId.get(r.id)?.saves ?? 0, conversations: byId.get(r.id)?.conversations ?? 0 }));
}

export async function setAvailable(id: string, isAvailable: boolean): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from("listings").update({ is_available: isAvailable }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function removeListing(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from("listings").update({ status: "removed" }).eq("id", id);
  if (error) throw new Error(error.message);
}

// Saved listings: in the account when signed in, otherwise in this browser.
const LOCAL_KEY = "internnest-saved";

export async function loadSaved(): Promise<(string | number)[]> {
  let local: (string | number)[] = [];
  try { local = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]"); } catch {}
  if (!supabase) return local;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return local;
  const { data } = await supabase.from("saved_listings").select("listing_id");
  const remote = (data ?? []).map((r: { listing_id: string }) => r.listing_id);
  // Keep sample listings (number ids) saved locally; real ones come from the account.
  return Array.from(new Set([...remote, ...local.filter((id) => typeof id === "number")]));
}

export async function setSaved(id: string | number, saved: boolean, all: (string | number)[]): Promise<void> {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); } catch {}
  if (!supabase || typeof id !== "string") return;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  if (saved) await supabase.from("saved_listings").upsert({ listing_id: id });
  else await supabase.from("saved_listings").delete().eq("listing_id", id);
}
