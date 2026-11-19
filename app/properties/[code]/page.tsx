import { PropertyDetailView } from "@/components/properties/property-detail-view";

export default async function PropertyDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <PropertyDetailView code={code} />;
}
