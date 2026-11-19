import { CardDetailView } from "@/components/card/card-detail-view";

export default async function CardDetailPage({ params }: { params: Promise<{ cardId: string }> }) {
  const { cardId } = await params;
  return <CardDetailView cardId={cardId} />;
}
