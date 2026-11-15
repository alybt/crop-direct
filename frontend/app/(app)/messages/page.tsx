import type { Metadata } from "next";
import { MessagesView } from "@/features/messages";

export const metadata: Metadata = {
  title: "Messages",
};

export default function MessagesPage() {
  return <MessagesView />;
}
