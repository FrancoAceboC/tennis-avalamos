'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Member = { id: string; name: string };

export default function LoginPage() {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState('');
  const [pin, setPin] = useState('');
  const [groupName, setGroupName] = useState('Tennis Avalamos');
  const [setupRequired, setSetupRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/members', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        setMembers(data.members ?? []);
        setGroupName(data.groupName ?? 'Tennis Avalamos');
        setSetupRequired(Boolean(data.setupRequired));
        if (data.members?.[0]) setMemberId(data.members[0].id);
      })
      .catch(() => setError('No se pudo cargar el grupo.'))
      .finally(() => setLoading(false));
  }, []);

  async function login() {
    setError('');
    setSubmitting(true);
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId, pin }),
    });
    const data = await response.json();
    setSubmitting(false);
    if (!response.ok) return setError(data.error ?? 'No se pudo iniciar sesión.');
    router.push('/rankings');
    router.refresh();
  }

  return (
    <main className="auth-shell">
      <div className="brand"><span className="brand-ball">🎾</span> Tennis Avalamos</div>
      <section className="card auth-card">
        <h1>{groupName}</h1>
        <p className="muted">Elegí tu nombre, ingresá tu PIN y votá en secreto. Tus votos quedan guardados y ocultos. Los resultados se revelan recién cuando los 9 completan y finalizan sus 200 votos.</p>
        {error && <div className="error">{error}</div>}
        {loading ? (
          <p className="muted"><span className="spinner" />Cargando grupo…</p>
        ) : setupRequired ? (
          <>
            <div className="setup-note">Todavía no hay integrantes cargados. Primero configurá el grupo.</div>
            <button className="primary-btn" style={{ marginTop: 14 }} onClick={() => router.push('/setup')}>Configurar grupo</button>
          </>
        ) : (
          <>
            <div className="field">
              <label className="label" htmlFor="member">¿Quién sos?</label>
              <select id="member" className="select" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label className="label" htmlFor="pin">PIN</label>
              <input id="pin" className="input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" type="password" placeholder="••••" onKeyDown={(e) => e.key === 'Enter' && login()} />
            </div>
            <button className="primary-btn" disabled={submitting || !memberId || pin.length < 4} onClick={login}>{submitting ? 'Ingresando…' : 'Entrar'}</button>
          </>
        )}
      </section>
    </main>
  );
}
