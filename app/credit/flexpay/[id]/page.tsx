import { FlexPayDetailView } from "@/components/credit/flexpay-detail-view";

export default async function FlexPayDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FlexPayDetailView id={id} />;
}
