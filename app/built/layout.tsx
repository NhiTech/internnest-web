import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it's built" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
