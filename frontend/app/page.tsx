import Image from "next/image";
import LoginPage from "@/shared/login/page";

export default function Home() {
  return (
    <main>
      <h1>Welcome to CropDirect</h1>
      <LoginPage/>
    </main>
  );
}
