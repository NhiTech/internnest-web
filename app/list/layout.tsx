import type { Metadata } from "next";

export const metadata: Metadata = { title: "List your place" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
