import { redirect } from 'next/navigation';
import { getSessionMemberId } from '@/lib/session';
import RankingsClient from '@/components/RankingsClient';

export default async function RankingsPage() {
  const memberId = await getSessionMemberId();
  if (!memberId) redirect('/login');
  return <RankingsClient />;
}
