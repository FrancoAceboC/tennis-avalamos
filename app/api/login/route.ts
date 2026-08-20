import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { verifyPin } from '@/lib/pins';
import { setSession } from '@/lib/session';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const memberId = String(body.memberId ?? '');
    const pin = String(body.pin ?? '');

    if (!memberId || !/^\d{4,8}$/.test(pin)) {
      return NextResponse.json({ error: 'Seleccioná tu nombre e ingresá tu PIN.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: member, error } = await supabase
      .from('members')
      .select('id,name,pin_hash,active')
      .eq('id', memberId)
      .maybeSingle();

    if (error || !member || !member.active || !verifyPin(pin, member.pin_hash)) {
      return NextResponse.json({ error: 'Nombre o PIN incorrecto.' }, { status: 401 });
    }

    await setSession(member.id);
    return NextResponse.json({ ok: true, name: member.name });
  } catch {
    return NextResponse.json({ error: 'No se pudo iniciar sesión.' }, { status: 500 });
  }
}
