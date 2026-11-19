import { ExpenseDetailView } from "@/components/expenses/expense-detail-view";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ expenseId: string }> }) {
  const { expenseId } = await params;
  return <ExpenseDetailView expenseId={expenseId} />;
}
