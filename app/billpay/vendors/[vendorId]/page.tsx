import { VendorDetailView } from "@/components/billpay/vendor-detail-view";

export default async function VendorDetailPage({ params }: { params: Promise<{ vendorId: string }> }) {
  const { vendorId } = await params;
  return <VendorDetailView vendorId={vendorId} />;
}
