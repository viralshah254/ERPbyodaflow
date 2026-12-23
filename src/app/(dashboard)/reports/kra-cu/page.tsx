import { redirect } from "next/navigation";

/** KRA CU numbers now live on the KRA signing monitor (Sales and Purchases tabs). */
export default function KraCuReportPage() {
  redirect("/finance/kra-signing");
}
