import { useState, type CSSProperties, type FormEvent } from 'react';
import {
  Activity, ArrowRight, Download, Globe2, KeyRound, LogOut, Orbit,
  Shield, Sparkles, Trash2, Upload, UserRound,
} from 'lucide-react';
import { getProfessionProfile, professions } from '../engine/character';
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS } from '../engine/attributes';
import {
  DEFAULT_WORLD_THEME_ID, WORLD_THEMES, getWorldTheme, worldProfessionLabel,
  type WorldTheme, type WorldThemeId,
} from '../engine/multiverse';
import type { LocalWorldSummary } from '../persistence/save';

export interface NexoCreateParams {
  themeId: WorldThemeId;
  worldName: string;
  characterName: string;
  profession: string;
  seed: string;
}

interface NexoScreenProps {
  operator: string;
  worlds: LocalWorldSummary[];
  loadingWorlds: boolean;
  error: string;
  importError?: string;
  creating: boolean;
  onChangeOperator: () => void;
  onCreate: (params: NexoCreateParams) => void;
  onOpen: (key: string) => void;
  onDelete: (key: string) => void;
  onExport: (key: string) => void;
  onImport: (file: File) => void;
  onMultiplayer: () => void;
  multiplayerConfigured: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function worldThemeVars(theme: WorldTheme): CSSProperties {
  return {
    '--teal': theme.accent,
    '--teal-dim': hexToRgba(theme.accent, 0.12),
    '--pink': theme.accentAlt,
    '--pink-dim': hexToRgba(theme.accentAlt, 0.12),
    '--corner': `0 0 0 8px ${theme.accent}`,
    '--theme-bg': hexToRgba(theme.accent, 0.08),
  } as CSSProperties;
}

/** El Nexo es un puerto neutral entre universos: plata, grafito y blanco humo.
    El color de cada mundo vive solo en su tarjeta/portal, nunca en la consola. */
export const NEXO_NEUTRAL_VARS = {
  '--teal': '#e7edef',
  '--teal-dim': 'rgba(231, 237, 239, 0.13)',
  '--pink': '#a9bfc9',
  '--pink-dim': 'rgba(169, 191, 201, 0.14)',
  '--corner': '0 0 0 8px #e7edef',
  '--theme-bg': 'rgba(190, 205, 214, 0.07)',
} as CSSProperties;

/** Anillo orbital con un nodo por temática: el Nexo no pertenece a ningún mundo. */
function NexoBackdrop() {
  return <div className="nexo-backdrop" aria-hidden="true">
    <div className="nexo-stargate" />
    <div className="nexo-prism" />
    <div className="nexo-orbit">
      {WORLD_THEMES.map((entry, index) => <span
        key={entry.id}
        className="nexo-orbit-node"
        title={entry.name}
        style={{ '--orbit-angle': `${index * (360 / WORLD_THEMES.length)}deg`, '--orbit-color': entry.accent } as CSSProperties}
      />)}
    </div>
    <div className="nexo-particles">
      {Array.from({ length: 18 }, (_, index) => <span
        key={index}
        style={{
          '--particle-x': `${(index * 53) % 100}%`,
          '--particle-delay': `${-(index * 1.7).toFixed(1)}s`,
          '--particle-duration': `${11 + (index % 5) * 3}s`,
        } as CSSProperties}
      />)}
    </div>
    <div className="nexo-grid" />
    <div className="nexo-constellation" />
  </div>;
}

export function OperatorGate({ onSubmit, error }: { onSubmit: (operator: string) => void; error?: string }) {
  const [operator, setOperator] = useState('');
  return <div className="nexo-screen operator-gate" style={NEXO_NEUTRAL_VARS}>
    <NexoBackdrop />
    <header className="nexo-header">
      <div className="brand-lockup"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE CICATRICES</span></div></div>
      <span className="nexo-stamp">PUERTO NEUTRO // MULTIVERSO</span>
    </header>
    <main className="operator-card">
      <div className="eyebrow"><span className="scan-light" /> IDENTIFICACIÓN DE OPERADOR</div>
      <h1>Antes de cruzar<br /><em>un mundo,</em> nombra al operador.</h1>
      <p>El Nexo no pertenece a ninguna época ni a ninguna ley. Tu usuario identifica la consola local; después elegirás en qué universo abrir o reanudar una partida.</p>
      <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (operator.trim()) onSubmit(operator.trim()); }}>
        <label className="field-label" htmlFor="operator-name">Usuario o alias <small>Se guarda solo en este dispositivo.</small></label>
        <div className="operator-field">
          <UserRound size={16} />
          <input id="operator-name" autoComplete="nickname" value={operator} onChange={(event) => setOperator(event.target.value)} maxLength={28} placeholder="Ej. Vanta" required />
        </div>
        {error && <p className="inline-error">{error}</p>}
        <button className="primary-cta" type="submit" disabled={!operator.trim()}>ENTRAR AL NEXO <ArrowRight size={17} /></button>
      </form>
      <div className="operator-foot"><Orbit size={14} /> SEIS TEMÁTICAS · MUNDOS PERSISTENTES · SIN CUENTA OBLIGATORIA</div>
    </main>
    <footer className="nexo-footer"><span>EL NEXO CONECTA TODOS LOS UNIVERSOS</span><span>CONSOLA LOCAL</span></footer>
  </div>;
}

function freshSeed(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return `mundo-${values[0].toString(16).toUpperCase()}`;
}

export function NexoScreen({
  operator, worlds, loadingWorlds, error, importError, creating, onChangeOperator, onCreate, onOpen, onDelete, onExport, onImport, onMultiplayer, multiplayerConfigured,
}: NexoScreenProps) {
  const [themeId, setThemeId] = useState<WorldThemeId>(DEFAULT_WORLD_THEME_ID);
  const [worldName, setWorldName] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [profession, setProfession] = useState('Cazador de Cicatrices');
  const [seed, setSeed] = useState(freshSeed);
  const [importOpen, setImportOpen] = useState(false);
  const theme = getWorldTheme(themeId);
  const profile = getProfessionProfile(profession);
  const strongAttributes = ATTRIBUTE_KEYS
    .map((key, index) => ({ label: ATTRIBUTE_LABELS[key], value: profile.stats[index] ?? 0 }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 3);

  const selectTheme = (next: WorldThemeId) => {
    const previous = getWorldTheme(themeId);
    if (profession === previous.defaultProfession) setProfession(getWorldTheme(next).defaultProfession);
    setThemeId(next);
  };

  const submitCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating || !seed.trim()) return;
    onCreate({ themeId, worldName: worldName.trim(), characterName: characterName.trim() || operator, profession, seed: seed.trim() });
  };

  return <div className="nexo-screen" style={NEXO_NEUTRAL_VARS}>
    <NexoBackdrop />
    <header className="nexo-header">
      <div className="brand-lockup"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE CICATRICES</span></div></div>
      <div className="nexo-operator"><span className="nexo-operator-id"><UserRound size={14} /> {operator}</span><button type="button" className="nexo-text-button" onClick={onChangeOperator}><LogOut size={13} /> Cambiar alias local</button></div>
    </header>
    <main className="nexo-content">
      <section className="nexo-intro">
        <div className="eyebrow"><span className="scan-light" /> EL NEXO // MULTIVERSO</div>
        <h1>Todos los mundos<br /><em>son puertas.</em></h1>
        <p>No existe una sola Tierra ni un solo final. Reanuda un universo anclado en esta consola o abre uno nuevo con su propia época, fauna, facciones y reglas de atmósfera.</p>
        <div className="nexo-metrics"><span><b>{String(worlds.length).padStart(2, '0')}</b> MUNDOS ANCLADOS</span><span><b>{String(WORLD_THEMES.length).padStart(2, '0')}</b> TEMÁTICAS</span></div>
      </section>

      <div className="nexo-columns">
        <section className="nexo-panel" aria-labelledby="nexo-worlds">
          <div className="nexo-panel-head"><h2 id="nexo-worlds">Mundos anclados</h2><span>LOCAL · {worlds.length}</span></div>
          {loadingWorlds && <p className="nexo-muted">Leyendo la biblioteca local…</p>}
          {!loadingWorlds && worlds.length === 0 && <p className="nexo-muted">Todavía no hay mundos en esta consola. Abre uno en el panel de portales.</p>}
          <div className="nexo-world-list">
            {worlds.map((world, index) => {
              const entryTheme = getWorldTheme(world.themeId);
              return <article key={world.key} className="nexo-world-card" style={{ ...worldThemeVars(entryTheme), '--rise-delay': `${Math.min(index, 8) * 55}ms` } as CSSProperties}>
                <div className="nexo-world-glyph" aria-hidden="true">{entryTheme.glyph}</div>
                <div className="nexo-world-info">
                  <div className="nexo-world-name">{world.name}</div>
                  <div className="nexo-world-meta">{entryTheme.name} · {world.playerName} · DÍA {String(world.day).padStart(2, '0')} {String(world.hour).padStart(2, '0')}:00</div>
                  <div className="nexo-world-seed">SEMILLA {world.seed.slice(0, 22)}</div>
                </div>
                <div className="nexo-world-actions">
                  <button type="button" className="action-button primary" onClick={() => onOpen(world.key)}>Entrar <ArrowRight size={14} /></button>
                  <button type="button" className="icon-button" title="Exportar respaldo" aria-label={`Exportar ${world.name}`} onClick={() => onExport(world.key)}><Download size={14} /></button>
                  <button type="button" className="icon-button danger" title="Eliminar mundo" aria-label={`Eliminar ${world.name}`} onClick={() => onDelete(world.key)}><Trash2 size={14} /></button>
                </div>
              </article>;
            })}
          </div>
          <div className="nexo-panel-foot">
            <button type="button" className="nexo-text-button" aria-expanded={importOpen} onClick={() => setImportOpen((current) => !current)}><Upload size={14} /> Importar respaldo JSON</button>
            {importOpen && <label className="field-label nexo-import-input">Archivo de partida<input type="file" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.currentTarget.value = ''; }} /></label>}
            {importOpen && importError && <p className="nexo-import-error" role="alert">{importError}</p>}
            <p className="nexo-local-note">Los mundos se guardan en este navegador (IndexedDB), no en una cuenta. Exporta un respaldo antes de cambiar de dispositivo o borrar datos del navegador.</p>
          </div>
        </section>

        <section className="nexo-panel nexo-create-panel" aria-labelledby="nexo-create">
          <div className="nexo-panel-head"><h2 id="nexo-create">Abrir un nuevo mundo</h2><span>01 / PORTAL</span></div>
          <div className="nexo-theme-grid" role="radiogroup" aria-label="Temática del mundo">
            {WORLD_THEMES.map((entry, index) => <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={entry.id === themeId}
              tabIndex={entry.id === themeId ? 0 : -1}
              className={`nexo-theme-card ${entry.id === themeId ? 'selected' : ''}`}
              style={{ ...worldThemeVars(entry), '--rise-delay': `${index * 45}ms` } as CSSProperties}
              onClick={() => selectTheme(entry.id)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                event.preventDefault();
                const step = event.key === 'ArrowRight' ? 1 : -1;
                const next = WORLD_THEMES[(index + step + WORLD_THEMES.length) % WORLD_THEMES.length]!;
                selectTheme(next.id);
                event.currentTarget.closest('.nexo-theme-grid')?.querySelectorAll<HTMLButtonElement>('.nexo-theme-card')[WORLD_THEMES.indexOf(next)]?.focus();
              }}
            >
              <span className="nexo-theme-top"><b>{entry.glyph}</b><small>{entry.era}</small></span>
              <strong>{entry.name}</strong>
              <em>{entry.signature}</em>
            </button>)}
          </div>
          <div className="nexo-theme-detail" key={theme.id} style={worldThemeVars(theme)}>
            <div className="nexo-theme-detail-head"><Sparkles size={14} /><b>{theme.name}</b><span>{theme.signature}</span></div>
            <p>{theme.description}</p>
            <div className="nexo-theme-terms"><span>PORTAL: <b>{theme.terms.scar}</b></span><span>MONEDA: <b>{theme.terms.credits}</b></span><span>{theme.terms.faction}: <b>{theme.terms.sector}</b></span></div>
            <p className="world-risk-note"><b>Primer riesgo:</b> {theme.startingRisk}</p>
          </div>
          <form className="nexo-form" onSubmit={submitCreate}>
            <div className="nexo-form-row">
              <label className="field-label">Nombre del mundo <small>Opcional.</small><input value={worldName} onChange={(event) => setWorldName(event.target.value)} maxLength={64} placeholder={`Ej. ${theme.name} · Puerta 01`} disabled={creating} /></label>
              <label className="field-label">Personaje<input value={characterName} onChange={(event) => setCharacterName(event.target.value)} maxLength={28} placeholder={operator} disabled={creating} /></label>
            </div>
            <div className="nexo-form-row">
              <label className="field-label">Punto de partida<select value={profession} onChange={(event) => setProfession(event.target.value)} disabled={creating}>
                {professions.map((entry) => <option key={entry} value={entry}>{worldProfessionLabel(theme, entry)}</option>)}
              </select></label>
              <div className="profile-brief" aria-live="polite">
                <p><b>Estilo:</b> {profile.style}</p>
                <div className="profile-stats">{strongAttributes.map((entry) => <span key={entry.label}><b>{entry.label}</b> {entry.value}</span>)}</div>
                <p className="profile-kit"><b>Equipo inicial:</b> {profile.starterKit}</p>
                <p><b>Rasgos:</b> {profile.skills.map(([name]) => name).join(' · ')}</p>
              </div>
            </div>
            <details className="nexo-advanced">
              <summary>Opciones avanzadas</summary>
              <label className="field-label">Semilla del mundo <small>Reproducible: la misma semilla con las mismas decisiones genera el mismo mundo.</small><div className="nexo-seed-field"><input value={seed} onChange={(event) => setSeed(event.target.value)} maxLength={36} disabled={creating} /><button type="button" title="Nueva semilla" aria-label="Nueva semilla" onClick={() => setSeed(freshSeed())} disabled={creating}><Activity size={14} /></button></div></label>
            </details>
            {error && <p className="inline-error" role="alert">{error}</p>}
            <button className="primary-cta" type="submit" disabled={creating || !seed.trim()}>{creating ? 'ABRIENDO PORTAL…' : `CRUZAR A ${theme.name.toUpperCase()}`}<ArrowRight size={17} /></button>
          </form>
        </section>
      </div>

      {multiplayerConfigured && <section className="nexo-network">
        <div><Globe2 size={18} /><div><b>Mundos compartidos</b><span>Crea o únete a universos persistentes con otras personas mediante la red.</span></div></div>
        <button type="button" className="action-button" onClick={onMultiplayer}>Acceder a la red <ArrowRight size={15} /></button>
      </section>}
    </main>
    <footer className="nexo-footer"><span>NEXO NEUTRO · CADA MUNDO DEFINE SU PROPIA ATMÓSFERA</span><span><Shield size={12} /> GUARDADO LOCAL POR MUNDO</span><span><KeyRound size={12} /> SIN CUENTA OBLIGATORIA</span></footer>
  </div>;
}
