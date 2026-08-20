import { redirect } from 'next/navigation';
import { getSessionMemberId } from '@/lib/session';

export default async function Home() {
  const memberId = await getSessionMemberId();
  redirect(memberId ? '/rankings' : '/login');
}
