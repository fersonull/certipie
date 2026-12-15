import type { Metadata } from "next";
import GeneratePage from "@/components/editor/GeneratePage";

export const metadata: Metadata = { title: "Generate · certipie." };

export default function Page() {
  return <GeneratePage />;
}
