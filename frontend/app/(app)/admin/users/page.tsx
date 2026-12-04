import type { Metadata } from "next";
import { UsersView } from "@/features/admin";

export const metadata: Metadata = {
  title: "User Management",
};

export default function AdminUsersPage() {
  return <UsersView />;
}
