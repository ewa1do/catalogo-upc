import { redirect } from "next/navigation";

// La pantalla principal es el listado. Si no hay sesión, el listado lleva al login.
export default function Home() {
  redirect("/products");
}
