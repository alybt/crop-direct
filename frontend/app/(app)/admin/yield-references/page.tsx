import { redirect } from "next/navigation";

export default function Page() {
  redirect("/admin/crops?main=yields&yield=prediction");
}
