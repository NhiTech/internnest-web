import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it works and house rules" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
