import React, { useState } from 'react';
import { HeartHandshake, Plus, Trash2 } from 'lucide-react';
import type { AppStatePayload } from '../lib/backend';
import { HomeBrandMascot } from './MascotArt';

interface RulesViewProps {
  state: AppStatePayload;
  onCreateRule: (payload: { title: string; who?: string; note?: string }) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

export const RulesView: React.FC<RulesViewProps> = ({ state, onCreateRule, onDeleteRule }) => {
  const isAdmin = state.currentUser.role === 'admin';
  const [title, setTitle] = useState('');
  const [who, setWho] = useState('Wszyscy domownicy');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onCreateRule({ title, who, note });
      setTitle('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się dodać zasady.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (ruleId: string) => {
    setError(null);
    setDeletingId(ruleId);
    try {
      await onDeleteRule(ruleId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się usunąć zasady.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <section className="card" aria-labelledby="rules-main-heading">
        <div className="zone-header" style={{ marginBottom: '0.9rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--brand-primary)' }}>
              <HeartHandshake size={24} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow" style={{ color: 'var(--brand-primary)' }}>
                {state.home.name}
              </span>
              <h2 id="rules-main-heading" className="zone-heading">
                Zasady wspólne domu
              </h2>
              <p className="zone-sub">
                Ustalenia obowiązujące wszystkich domowników na co dzień (poza cotygodniowym dyżurem stref).
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>
            {error}
          </div>
        )}

        {state.rules.length === 0 ? (
          <p className="small-note">
            W tym domu nie dodano jeszcze żadnych zasad wspólnych.
          </p>
        ) : (
          <ul className="rules-list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {state.rules.map((rule, idx) => (
              <li key={rule.id} className="rule-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '1.02rem', fontWeight: 800 }}>
                      {idx + 1}. {rule.title}
                    </div>
                    <div className="rule-meta">
                      <span>
                        <strong>Kto:</strong> {rule.who}
                      </span>
                      {rule.note && (
                        <span>
                          <strong>Uwaga:</strong> {rule.note}
                        </span>
                      )}
                    </div>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={`Usuń zasadę: ${rule.title}`}
                      disabled={deletingId === rule.id}
                      onClick={() => void handleDelete(rule.id)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isAdmin && (
        <section className="card" aria-labelledby="add-rule-heading">
          <h2 id="add-rule-heading" style={{ fontSize: '1.08rem', marginBottom: '0.75rem' }}>
            Dodaj nową zasadę domu
          </h2>
          <form className="form-stack" onSubmit={handleAddRule}>
            <div className="field-group">
              <label className="field-label" htmlFor="rule-title">
                Zasada
              </label>
              <input
                id="rule-title"
                name="title"
                type="text"
                className="input-control"
                required
                minLength={2}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="np. Zmywamy naczynia od razu po posiłku"
              />
            </div>

            <div className="admin-user-fields">
              <div className="field-group">
                <label className="field-label" htmlFor="rule-who">
                  Kogo dotyczy?
                </label>
                <input
                  id="rule-who"
                  name="who"
                  type="text"
                  className="input-control"
                  maxLength={80}
                  value={who}
                  onChange={(e) => setWho(e.target.value)}
                />
              </div>

              <div className="field-group" style={{ gridColumn: 'span 2' }}>
                <label className="field-label" htmlFor="rule-note">
                  Dodatkowa notatka (opcjonalnie)
                </label>
                <input
                  id="rule-note"
                  name="note"
                  type="text"
                  className="input-control"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="np. Nie zostawiamy naczyń w zlewie na noc"
                />
              </div>
            </div>

            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <Plus size={16} aria-hidden="true" />
                {busy ? 'Dodawanie...' : 'Dodaj zasadę'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="card" style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
        <HomeBrandMascot size={58} />
        <div>
          <h3 style={{ fontSize: '1rem', marginBottom: '0.2rem' }}>Jak działa rotacja w domu?</h3>
          <p className="small-note">
            Strefy przesuwają się automatycznie w każdy poniedziałek o 00:00 czasu polskiego pomiędzy domownikami biorącymi udział w grafiku.
          </p>
        </div>
      </section>
    </div>
  );
};
