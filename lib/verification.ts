import { supabase, isSupabaseConfigured } from "@/lib/supabase";

// Proof documents for listing verification. Files go to the private `verification-docs` bucket; the rules that matter
// (who can upload, who can read, who can approve) are enforced in Supabase, see
// supabase/migrations/20261123_listing_verification.sql.

export type DocType = "lease_page" | "sublease_permission" | "proof_of_address" | "landlord_ownership";

export const DOC_TYPES: Record<DocType, { label: string; hint: string }> = {
  lease_page: {
    label: "Lease (first page)",
    hint: "The page with your name, the address and the lease dates.",
  },
  sublease_permission: {
    label: "Permission to sublet",
    hint: "The lease clause that allows subletting, or an email or letter from your landlord agreeing to it.",
  },
  proof_of_address: {
    label: "Proof of address",
    hint: "A recent utility bill or renter's insurance page with your name and the address.",
  },
  landlord_ownership: {
    label: "Proof of ownership or management",
    hint: "A property tax bill, deed page, or management agreement for this address.",
  },
};

// Which documents each kind of poster is asked for. The first one is required to be reviewed at all.
export const DOCS_FOR: Record<"intern" | "landlord", DocType[]> = {
  intern: ["lease_page", "sublease_permission", "proof_of_address"],
  landlord: ["landlord_ownership"],
};

export const MAX_BYTES = 10 * 1024 * 1024; // matches the bucket's file_size_limit
const EXTENSION: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
};

/** Why a file can't be uploaded, or null if it can. The bucket checks the same rules server-side. */
export function fileProblem(file: File): string | null {
  if (!EXTENSION[file.type]) return "Upload a PDF, JPG, PNG or HEIC file.";
  if (file.size > MAX_BYTES) return "Files must be 10 MB or smaller.";
  return null;
}

/** Uploads one document for a listing and records it for review. */
export async function submitVerificationDoc(listingId: string, docType: DocType, file: File): Promise<void> {
  if (!isSupabaseConfigured || !supabase) throw new Error("Verification isn't available right now.");
  const problem = fileProblem(file);
  if (problem) throw new Error(problem);

  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Please sign in to verify your listing.");

  // The random name keeps the original file name (which can contain personal details) out of storage.
  const path = `${userId}/${listingId}/${crypto.randomUUID()}.${EXTENSION[file.type]}`;
  const { error: uploadError } = await supabase.storage
    .from("verification-docs")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) throw new Error(uploadError.message);

  const { error: rowError } = await supabase
    .from("verification_docs")
    .insert({ listing_id: listingId, owner_id: userId, doc_type: docType, storage_path: path });
  if (rowError) {
    // Don't leave an orphaned file behind if the record couldn't be saved.
    await supabase.storage.from("verification-docs").remove([path]);
    throw new Error(rowError.message);
  }
}
