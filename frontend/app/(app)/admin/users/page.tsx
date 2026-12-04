import type { Metadata } from "next";
import { UsersView } from "@/features/admin";

export const metadata: Metadata = {
  title: "User management",
};

export default function AdminUsersPage() {
  return <UsersView />;
}
