'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function SetupPage() {
  const router = useRouter();
  const [groupName, setGroupName] = useState('Los 9 del tenis');
  const [setupSecret, setSetupSecret] = useState('');
  const [members, setMembers] = useState(Array.from({ length: 9 }, (_, i) => ({ name: '', pin: '' })));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function updateMember(index: number, key: 'name' | 'pin', value: string) {
    setMembers((current) => current.map((m, i) => i === index ? { ...m, [key]: key === 'pin' ? value.replace(/\D/g, '').slice(0, 8) : value } : m));
  }

  async function submit() {
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupName, setupSecret, members }),
      });

      const contentType = response.headers.get('content-type') ?? '';
      const data = contentType.includes('application/json')
        ? await response.json()
        : { error: `El servidor respondió ${response.status}. Revisá la terminal de Next.js.` };

      if (!response.ok) {
        setError(data.error ?? 'No se pudo configurar.');
        return;
      }

      router.push('/login');
      router.refresh();
    } catch {
      setError('No se pudo conectar con el servidor. Revisá que npm run dev siga ejecutándose.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell" style={{ width: 'min(680px, calc(100% - 28px))' }}>
      <div className="brand"><span className="brand-ball">🎾</span> Tennis Avalamos</div>
      <section className="card auth-card">
        <h1>Configurar el grupo</h1>
        <p className="muted">Esto se hace una sola vez. Cargá los 9 nombres y un PIN para cada uno.</p>
        {error && <div className="error">{error}</div>}
        <div className="field">
          <label className="label" htmlFor="group">Nombre del grupo</label>
          <input id="group" className="input" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
        </div>
        <div className="member-grid">
          {members.map((member, index) => (
            <div className="member-row" key={index}>
              <input className="input" aria-label={`Nombre integrante ${index + 1}`} placeholder={`Integrante ${index + 1}`} value={member.name} onChange={(e) => updateMember(index, 'name', e.target.value)} />
              <input className="input" aria-label={`PIN integrante ${index + 1}`} placeholder="PIN (4-8)" inputMode="numeric" type="password" value={member.pin} onChange={(e) => updateMember(index, 'pin', e.target.value)} />
            </div>
          ))}
        </div>
        <div className="field" style={{ marginTop: 18 }}>
          <label className="label" htmlFor="secret">Código de configuración</label>
          <input id="secret" className="input" type="password" value={setupSecret} onChange={(e) => setSetupSecret(e.target.value)} placeholder="El valor de SETUP_SECRET" />
        </div>
        <button className="primary-btn" onClick={submit} disabled={loading}>{loading ? 'Guardando…' : 'Crear grupo de 9'}</button>
      </section>
    </main>
  );
}
