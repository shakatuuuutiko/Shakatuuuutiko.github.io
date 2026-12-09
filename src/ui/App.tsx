import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Backpack, Bell, BookOpen, ChevronRight, CircleDollarSign,
  Clock3, Cpu, Crosshair, Download, Eye, FileText, Heart, Hexagon, Map as MapIcon,
  MapPin, MessageSquare, Plus, Radio, ScanLine, Settings, Shield, ShoppingCart,
  Sparkles, Terminal, Upload, UserRound, Users, Wallet, Wrench, X, Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ActionOutcome, GameState, Item } from '../engine/types';
import type { GameAction } from '../engine/actions';
import { createCharacter, learnableSkills, professions, SKILL_UNLOCK_COST } from '../engine/character';
import { loadGame, saveGame, deleteGame, exportGame, importGame } from '../persistence/save';
import { narrateOutcome } from '../narrative/narrator';
import { parsePanelNavigation } from './commands';
import { createDefaultPresentationState, readPresentationPreferences, restoreLegacyPresentation, writePresentationPreferences, type PanelId, type PresentationState } from './preferences';
import { getMarketPrice, getPlayerMarketRelationship } from '../engine/market';
import { missionIsReady, missionProgress, missionRequired } from '../engine/missions';
import { isScarAccessible } from '../engine/scars';

const panels: Array<{ id: PanelId; label: string; icon: LucideIcon }> = [
  { id: 'mundo', label: 'Registro', icon: FileText },
  { id: 'inventario', label: 'Carga', icon: Backpack },
  { id: 'mapa', label: 'Cartografía', icon: MapIcon },
  { id: 'bestiario', label: 'Bestiario', icon: Eye },
  { id: 'facciones', label: 'Facciones', icon: Users },
  { id: 'mercado', label: 'Mercado', icon: ShoppingCart },
  { id: 'misiones', label: 'Contratos', icon: BookOpen },
  { id: 'cicatrices', label: 'Cicatrices', icon: Hexagon },
  { id: 'progresion', label: 'Implantes / saber', icon: Cpu },
];

const panelTitles: Record<PanelId, string> = {
  mundo: 'Registro de campo', inventario: 'Carga recuperada', mapa: 'Cartografía sectorial',
  bestiario: 'Índice de fauna', facciones: 'Redes y jurisdicciones', mercado: 'Intercambio local',
  misiones: 'Contratos abiertos', cicatrices: 'Lecturas dimensionales', progresion: 'Ficha operativa',
};

function freshSeed(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return `2184-${values[0].toString(16).toUpperCase()}`;
}

function formatMoney(value: number): string {
  return Math.round(value).toLocaleString('es-419');
}

function percent(value: number, max: number): number {
  return Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
}

function StatBar({ label, value, max, tone = '' }: { label: string; value: number; max: number; tone?: string }) {
  return <div className="stat-bar-wrap">
    <div className="stat-bar-label"><span>{label}</span><b>{Math.round(value)}<i> / {max}</i></b></div>
    <div className={`stat-bar ${tone}`}><span style={{ width: `${percent(value, max)}%` }} /></div>
  </div>;
}

function Badge({ children, tone = '' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function ActionButton({ children, onClick, icon: Icon, tone = '', disabled = false }: {
  children: React.ReactNode; onClick: () => void; icon?: LucideIcon; tone?: string; disabled?: boolean;
}) {
  return <button className={`action-button ${tone}`} onClick={onClick} disabled={disabled}>
    {Icon && <Icon size={15} strokeWidth={1.8} />}<span>{children}</span>
  </button>;
}

function CreationScreen({ onCreate, onImport, savedExists, error, creating }: {
  onCreate: (name: string, profession: string, seed: string) => void;
  onImport: () => void;
  savedExists: boolean;
  error: string;
  creating: boolean;
}) {
  const [name, setName] = useState('');
  const [profession, setProfession] = useState('Cazador de Cicatrices');
  const [seed, setSeed] = useState(freshSeed);

  return <div className="creation-screen">
    <div className="creation-backdrop" aria-hidden="true">
      <div className="city-silhouette"><span /><span /><span /><span /><span /><span /></div>
      <div className="scar-sweep" />
      <div className="radar-grid" />
    </div>
    <header className="creation-header">
      <div className="brand-lockup"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE CICATRICES</span></div></div>
      <div className="year-stamp"><span>TIERRA</span><b>2184</b><i>CANAL ABIERTO</i></div>
    </header>
    <main className="creation-content">
      <div className="creation-copy">
        <div className="eyebrow"><span className="live-dot" /> SANDBOX // MUNDO PERSISTENTE</div>
        <h1>La frontera<br /><em>no termina aquí.</em></h1>
        <p>Las megaciudades cobran por respirar. En los páramos, una señal puede ser un umbral o una trampa. Tu nombre no cambia el mundo: tus decisiones sí dejan rastro.</p>
        <div className="opening-note"><div className="opening-mark"><Radio size={17} /></div><div><b>LECTURA SINCRONIZADA</b><span>Semillas reproducibles · reglas locales · sin conexión de pago</span></div></div>
      </div>
      <section className="create-card">
        <div className="card-kicker">NUEVO REGISTRO <span>01 / 04</span></div>
        <h2>Identificación de campo</h2>
        <label className="field-label" htmlFor="pc-name">Nombre o alias</label>
        <input id="pc-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={28} placeholder="Ej. Vanta" autoComplete="off" disabled={creating} />
        <label className="field-label" htmlFor="pc-profession">Punto de partida <small>El oficio define tus primeras aptitudes.</small></label>
        <select id="pc-profession" value={profession} onChange={(event) => setProfession(event.target.value)} disabled={creating}>
          {professions.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
        </select>
        <label className="field-label seed-label" htmlFor="world-seed">Semilla del mundo <small>Guárdala para reproducir esta generación.</small></label>
        <div className="seed-field"><input id="world-seed" value={seed} onChange={(event) => setSeed(event.target.value)} maxLength={36} disabled={creating} /><button title="Crear una semilla nueva" onClick={() => setSeed(freshSeed())} disabled={creating}><Activity size={15} /></button></div>
        {error && <p className="inline-error">{error}</p>}
        <button className="primary-cta" onClick={() => onCreate(name, profession, seed)} disabled={!seed.trim() || creating}>
          {creating ? 'GENERANDO MUNDO…' : 'INICIAR PARTIDA'} {creating ? <Activity size={17} className="spin" /> : <ChevronRight size={17} />}
        </button>
        {savedExists && <div className="saved-hint"><Shield size={14} /> Se detectó una partida guardada en este navegador.</div>}
        <button className="secondary-button create-import" onClick={onImport} disabled={creating}><Upload size={14} /> Importar respaldo JSON</button>
        <div className="local-save-note"><span className="save-led" /> Guardado automático local · IndexedDB</div>
      </section>
    </main>
    <footer className="creation-footer"><span>NO HAY CAMPAÑA PRINCIPAL</span><span>SIMULACIÓN MUNDIAL POR TURNOS</span><span>SEMILLA PROCEDURAL // {seed.slice(-6)}</span></footer>
  </div>;
}

function PlayerRail({ state, selectedPanel, onPanel }: { state: GameState; selectedPanel: PanelId; onPanel: (panel: PanelId) => void }) {
  const player = state.player;
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const weapon = player.inventory.find((entry) => entry.id === player.equipped.arma);
  const armor = player.inventory.find((entry) => entry.id === player.equipped.torso);
  return <aside className="left-rail">
    <section className="player-card panel-card">
      <div className="section-overline">OPERADOR <span className="status-live">EN LÍNEA</span></div>
      <div className="player-heading"><div className="avatar-frame"><UserRound size={24} /><span className="avatar-notch" /></div><div><h2>{player.name}</h2><p>{player.profession} <span>· NIV {player.level}</span></p></div></div>
      <div className="location-pill"><MapPin size={13} /><span>{location?.name ?? 'Sector no registrado'}</span></div>
      {location?.biomeName && <div className="location-biome">BIOMA · {location.biomeName}</div>}
      <StatBar label="INTEGRIDAD" value={player.health} max={player.maxHealth} tone="health" />
      <StatBar label="RESISTENCIA" value={player.stamina} max={player.maxStamina} tone="stamina" />
      <StatBar label="RADIACIÓN" value={player.radiation} max={100} tone="radiation" />
      <div className="quick-stats">
        <div><Wallet size={14} /><b>{formatMoney(player.credits)}</b><small>CR</small></div>
        <div><Cpu size={14} /><b>{player.cyberwareLoad}<small> / {player.cyberwareLimit}</small></b><small>CHROME</small></div>
      </div>
      <div className="attribute-row">
        {Object.entries(player.attributes).map(([key, value]) => <div key={key} title={key}><span>{key.slice(0, 3).toUpperCase()}</span><b>{value}</b></div>)}
      </div>
      <div className="equipped-strip"><span>EN USO</span><b>{weapon?.name ?? 'Sin arma'} <i>·</i> {armor?.name ?? 'Sin protección'}</b></div>
      {player.injuries.length > 0 && <div className="injury-tags">{player.injuries.map((injury) => <Badge key={injury} tone="danger">{injury}</Badge>)}</div>}
    </section>
    <nav className="main-nav" aria-label="Sistemas del juego">
      <div className="nav-label">SISTEMAS</div>
      {panels.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${selectedPanel === id ? 'active' : ''}`} onClick={() => onPanel(id)}>
        <Icon size={16} strokeWidth={1.8} /><span>{label}</span>{selectedPanel === id && <ChevronRight size={13} className="nav-caret" />}
      </button>)}
    </nav>
    <div className="rail-foot"><span className="rail-seed">SEED · {state.seed.slice(0, 12)}</span><span>PROTOCOLO UMBRAL / 2184</span></div>
  </aside>;
}

function WorldPanel({ state }: { state: GameState }) {
  const entries = [...state.journal].slice(-16).reverse();
  return <div className="world-panel">
    <div className="section-intro">
      <div><div className="eyebrow">BITÁCORA // {String(state.tick).padStart(4, '0')}</div><h2>Lo que ha cambiado</h2><p>El registro conserva consecuencias, no instrucciones.</p></div>
      <Badge tone="teal"><span className="live-dot" /> {entries.length} señales recientes</Badge>
    </div>
    <div className="journal-list" aria-live="polite">
      {entries.map((entry, index) => <article className={`journal-entry kind-${entry.kind} ${index === 0 ? 'newest' : ''}`} key={entry.id}>
        <div className="journal-marker"><span /></div>
        <div className="journal-body"><div className="journal-meta"><span>{entry.timeLabel}</span><b>{entry.tags?.[0] ?? entry.kind}</b></div><p>{entry.text}</p></div>
      </article>)}
      {entries.length === 0 && <div className="empty-state"><FileText size={24} /><b>Bitácora vacía</b><span>El próximo acontecimiento quedará registrado aquí.</span></div>}
    </div>
  </div>;
}

function InventoryPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const player = state.player;
  const items = player.inventory;
  const equipped = new Set(Object.values(player.equipped));
  const slots: Record<string, string | undefined> = player.equipped;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">INVENTARIO // MASA ESTIMADA {items.reduce((sum, item) => sum + item.weight * item.quantity, 0).toFixed(1)} KG</div><h2>Carga recuperada</h2><p>{items.reduce((sum, item) => sum + item.quantity, 0)} unidades · {player.credits} créditos disponibles</p></div><Badge tone="amber">{items.length} referencias</Badge></div>
    <div className="equipment-slots"><div className="slot-title">PLATAFORMA ACTIVA</div>{(['arma', 'torso', 'cabeza', 'implante'] as const).map((slot) => {
      const id = slots[slot];
      const item = [...items, ...player.installedCyberware].find((entry) => entry.id === id);
      return <div className="equipment-slot" key={slot}><span>{slot}</span><b>{item?.name ?? 'Sin asignar'}</b><small title={item?.contextBiomeName}>{item ? `${item.condition}% · ${item.rarity.replace('_', ' ')} · ${item.contextBiomeName ?? item.material}` : 'Ranura libre'}</small></div>;
    })}</div>
    <div className="item-list">
      {items.map((item) => <ItemCard key={item.id} item={item} isEquipped={equipped.has(item.id)} onEquip={() => act({ type: 'equip', itemId: item.id })} onRepair={() => act({ type: 'repair', itemId: item.id })} onModify={() => act({ type: 'modify', itemId: item.id })} onDismantle={() => act({ type: 'dismantle', itemId: item.id })} onUse={() => act({ type: 'useItem', itemId: item.id })} onInstall={() => act({ type: 'installCyberware', itemId: item.id })} />)}
      {items.length === 0 && <div className="empty-state"><Backpack size={25} /><b>La carga está vacía</b><span>Recupera materiales, comercia o completa una expedición.</span></div>}
    </div>
    <div className="craft-box"><div className="subhead"><div><div className="eyebrow">MESA DE CAMPO</div><h3>Fabricación rápida</h3></div><Wrench size={18} /></div><p>Las recetas verifican componentes en inventario antes de consumirlos.</p><div className="button-row"><ActionButton icon={Plus} onClick={() => act({ type: 'craft', recipe: 'field_patch' })}>Parche · 2 fibra</ActionButton><ActionButton icon={Plus} onClick={() => act({ type: 'craft', recipe: 'ammo_pack' })}>Munición · 2 metal</ActionButton><ActionButton icon={Plus} onClick={() => act({ type: 'craft', recipe: 'weapon_mod' })}>Módulo · 2 circuito</ActionButton></div></div>
  </div>;
}

function ItemCard({ item, isEquipped, onEquip, onRepair, onModify, onDismantle, onUse, onInstall }: {
  item: Item; isEquipped: boolean; onEquip: () => void; onRepair: () => void; onModify: () => void; onDismantle: () => void; onUse: () => void; onInstall: () => void;
}) {
  const rarityClass = item.rarity.replace('_', '-');
  return <article className={`item-card rarity-${rarityClass}`}>
    <div className="item-icon"><PackageIcon category={item.category} /></div>
    <div className="item-info"><div className="item-title"><h3>{item.name}</h3><Badge tone={rarityClass}>{item.rarity.replace('_', ' ')}</Badge></div><p>{item.description}</p><div className="item-attrs"><span>{item.category}</span><span>{item.quality}</span><span>{item.material}</span>{item.contextBiomeName && <span>bioma · {item.contextBiomeName}</span>}<span>{formatMoney(item.value)} cr</span>{item.quantity > 1 && <span>×{item.quantity}</span>}</div><div className="condition-line"><span>CONDICIÓN</span><div><i style={{ width: `${item.condition}%` }} /></div><b>{item.condition}%</b></div></div>
    <div className="item-actions">
      {item.category === 'consumible' && <button title="Usar consumible" onClick={onUse}><Heart size={14} /></button>}
      {item.slot && item.slot !== 'implante' && <button title={isEquipped ? 'Equipado' : 'Equipar'} className={isEquipped ? 'selected' : ''} onClick={onEquip}><Shield size={14} /></button>}
      {item.category === 'ciberware' && <button title="Instalar implante" onClick={onInstall} className="implant-action"><Cpu size={14} /></button>}
      {item.condition < 100 && <button title="Reparar" onClick={onRepair}><Wrench size={14} /></button>}
      {item.category !== 'consumible' && <button title="Modificar" onClick={onModify}><Zap size={14} /></button>}
      <button title="Desmantelar" onClick={onDismantle}><X size={14} /></button>
    </div>
  </article>;
}

function PackageIcon({ category }: { category: Item['category'] }) {
  const Icon = category === 'arma' ? Crosshair : category === 'ciberware' ? Cpu : category === 'material' ? Hexagon : category === 'armadura' ? Shield : category === 'consumible' ? Heart : Backpack;
  return <Icon size={19} strokeWidth={1.7} />;
}

function MapPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const locations = state.locations;
  const current = locations.find((entry) => entry.id === state.currentLocationId);
  const positions = locations.map((entry, index) => ({ entry, x: 9 + ((index * 29 + 12) % 78), y: 18 + ((index * 47 + 19) % 65) }));
  const coords = new Map(positions.map(({ entry, x, y }) => [entry.id, { x, y }]));
  const links = locations.flatMap((entry) => entry.connections.filter((target) => entry.id < target).map((target) => [entry.id, target] as const));
  const canReach = (locationId: string) => Boolean(current && !state.expedition && locationId !== current.id && (current.connections.length === 0 || current.connections.includes(locationId)));
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">SECTOR / RED DE RUTAS</div><h2>{current?.region ?? 'Territorio sin cartografiar'}</h2><p>Una ruta solo queda disponible si existe una conexión registrada.</p></div><div className="map-controls"><Badge tone="teal">{locations.filter((entry) => entry.discovered).length} / {locations.length} sectores</Badge><ActionButton icon={Plus} tone="primary" onClick={() => act({ type: 'scout' })}>Explorar frontera</ActionButton></div></div>
    <div className="sector-map">
      <div className="map-grid" />
      <div className="map-scanline" />
      <svg className="map-connections" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{links.map(([from, to], index) => { const a = coords.get(from); const b = coords.get(to); return a && b ? <line key={`${from}-${to}-${index}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null; })}</svg>
      {positions.map(({ entry, x, y }) => {
        const isCurrent = entry.id === current?.id;
        const reachable = canReach(entry.id);
        const routeLabel = state.expedition ? 'extracción necesaria' : reachable ? 'ruta disponible' : isCurrent ? 'posición actual' : 'fuera de ruta';
        return <button key={entry.id} className={`map-node ${isCurrent ? 'current' : ''} ${entry.discovered ? 'discovered' : 'unknown'} ${reachable ? 'reachable' : 'unavailable'}`} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => act({ type: 'travel', locationId: entry.id })} title={`${entry.name} · peligro ${entry.danger}/10 · ${routeLabel}`} aria-label={`${entry.discovered ? entry.name : 'Sector sin lectura'} · ${routeLabel}`} disabled={!reachable}>
          <span className="node-point" /><span className="node-label">{entry.discovered ? entry.name : 'SECTOR SIN LECTURA'}</span><span className="node-risk">R-{entry.danger}</span>
        </button>;
      })}
      <div className="map-axis axis-x">CORREDOR // {state.seed.slice(0, 4)}</div><div className="map-axis axis-y">2184 · {String(state.day).padStart(2, '0')}</div>
    </div>
    <div className="location-list">{locations.map((entry) => <div className={`location-row ${entry.id === current?.id ? 'current' : ''}`} key={entry.id}><div className="location-symbol"><MapPin size={15} /></div><div className="location-data"><b>{entry.discovered ? entry.name : 'Sector no inspeccionado'}</b><span>{entry.region} · {entry.environment}{entry.discovered && entry.biomeName ? ` · ${entry.biomeName}` : ''} · riesgo {entry.danger}/10</span></div><div className="location-status">{entry.id === current?.id ? <Badge tone="teal">POSICIÓN</Badge> : canReach(entry.id) ? <ActionButton icon={ChevronRight} onClick={() => act({ type: 'travel', locationId: entry.id })}>Cruzar</ActionButton> : <span>{state.expedition ? 'EXTRAE PRIMERO' : 'FUERA DE RUTA'}</span>}</div></div>)}</div>
    {Boolean(current?.buildings?.length) && <section className="structure-section"><div className="subhead"><div><div className="eyebrow">PLANO DEL SECTOR</div><h3>Instalaciones registradas</h3></div><Badge>{current?.buildings.length} estructuras</Badge></div><div className="structure-list">{current?.buildings.map((building) => <article className="structure-card" key={building.id}><div><b>{building.name}</b><span>{building.type} · {building.era.replace('precolapso', 'precolapso').replace('reconstruccion', 'reconstrucción')}</span><p>{building.description}</p><small>{building.services.join(' · ')}{building.factionControl ? ` · control: ${building.factionControl}` : ''}</small></div><strong>{building.condition}%</strong></article>)}</div></section>}
  </div>;
}

function BestiaryPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const creatures = state.creatures.filter((creature) => creature.discovered || state.knownCreatureIds.includes(creature.id) || creature.locationId === state.currentLocationId);
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">BIOREGISTRO // ESPECÍMENES</div><h2>Índice de fauna</h2><p>Hábitats, patrones territoriales y recursos observados.</p></div><Badge tone="amber">{creatures.length} firmas</Badge></div>
    <div className="creature-list">{creatures.map((creature) => <article className="creature-card" key={creature.id}>
      <div className={`creature-glyph ${creature.environment}`}><BioGlyph /></div><div className="creature-main"><div className="item-title"><h3>{creature.name}</h3><Badge tone={creature.threat > 7 ? 'danger' : creature.threat > 4 ? 'amber' : 'teal'}>{creature.threat > 7 ? 'PELIGROSO' : creature.threat > 4 ? 'HOSTIL' : 'VARIABLE'}</Badge></div><p>{creature.variant} · {creature.size} · {creature.category}</p><div className="creature-details"><span><MapPin size={12} /> {creature.biomeName ?? creature.environment}</span><span><Activity size={12} /> población {creature.population}</span><span><Eye size={12} /> inteligencia {creature.intelligence}/10</span>{creature.origin && <span>{creature.origin.replace('_', ' ')}</span>}</div><div className="creature-behavior">{creature.behavior} {creature.ecology}</div><div className="creature-tags">{creature.abilities.slice(0, 3).map((ability) => <Badge key={ability}>{ability}</Badge>)}{creature.weaknesses.slice(0, 2).map((weakness) => <Badge key={weakness} tone="teal">Débil: {weakness}</Badge>)}</div>{creature.anatomy && <details className="anatomy-disclosure"><summary>ANATOMÍA · {creature.bodyPlan ?? 'plan corporal no clasificado'} · {creature.anatomy.length} nodos raíz</summary><AnatomyTree nodes={creature.anatomy} /></details>}</div>
      <button className="target-button" title={state.expedition ? 'La fauna exterior no es alcanzable desde una Cicatriz; usa las acciones de caza dimensional' : creature.locationId === state.currentLocationId ? 'Atacar criatura' : 'La criatura no está en este sector'} onClick={() => act({ type: 'attack', targetId: creature.id })} disabled={Boolean(state.expedition) || creature.health <= 0 || creature.locationId !== state.currentLocationId}><Crosshair size={16} /><span>{creature.health <= 0 ? 'NEUTRALIZADA' : state.expedition ? 'EN EXPEDICIÓN' : creature.locationId === state.currentLocationId ? `${creature.health}/${creature.maxHealth}` : 'FUERA DE SECTOR'}</span></button>
    </article>)}{creatures.length === 0 && <div className="empty-state"><Eye size={25} /><b>Sin firmas registradas</b><span>Explora un territorio para empezar el bestiario.</span></div>}</div>
  </div>;
}

function BioGlyph() { return <><span /><i /><b /></>; }

function AnatomyTree({ nodes, depth = 0 }: { nodes: NonNullable<GameState['creatures'][number]['anatomy']>; depth?: number }) {
  if (depth > 12 || nodes.length === 0) return null;
  return <ul className="anatomy-tree">{nodes.map((node) => <li key={node.id}><span><b>{node.name} ×{node.quantity}</b> · {node.function}{node.exotic && <Badge tone="amber">EXÓTICA</Badge>}</span>{node.children.length > 0 && <AnatomyTree nodes={node.children} depth={depth + 1} />}</li>)}</ul>;
}

function FactionsPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const currentLocation = state.locations.find((entry) => entry.id === state.currentLocationId);
  const hasSettlement = Boolean(currentLocation?.settlementId && state.settlements.some((settlement) => settlement.id === currentLocation.settlementId));
  const canFoundOrganization = hasSettlement && state.player.credits >= 80 && !state.expedition;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">INTEL DE RED // ALIANZAS</div><h2>Redes y jurisdicciones</h2><p>La reputación con quien controla el sector y la afiliación alteran los precios locales; simpatía y membresía son distintas.</p></div><ActionButton icon={Plus} tone="primary" disabled={!canFoundOrganization} onClick={() => { const name = window.prompt('Nombre de la nueva organización independiente:'); if (name) act({ type: 'foundOrganization', name }); }}>{state.expedition ? 'Extrae primero' : !hasSettlement ? 'Requiere asentamiento' : state.player.credits < 80 ? 'Cuesta 80 cr' : 'Crear organización · 80 cr'}</ActionButton></div>
    <div className="faction-list">{state.factions.map((faction) => {
      const member = state.player.memberFactionIds.includes(faction.id);
      const rep = state.player.factionStanding[faction.id] ?? 0;
      const location = state.locations.find((entry) => faction.territoryIds.includes(entry.id));
      return <article key={faction.id} className={`faction-card ${member ? 'member' : ''}`}><div className="faction-mark"><Users size={19} /></div><div className="faction-content"><div className="item-title"><h3>{faction.name}</h3><Badge tone={member ? 'teal' : ''}>{member ? 'AFILIADA' : faction.kind}</Badge></div><p>{faction.objective}</p><div className="faction-stats"><span><b>{faction.members}</b> miembros</span><span><b>{faction.influence}</b> influencia</span><span><b>{faction.resources}</b> reserva</span><span><b>{rep}</b> reputación</span>{location && <span><MapPin size={12} /> {location.name}</span>}</div><div className="faction-activity"><i /> {faction.activity}</div></div>{!member && <ActionButton icon={Plus} onClick={() => act({ type: 'joinFaction', factionId: faction.id })}>Afiliarse</ActionButton>}</article>;
    })}</div>
  </div>;
}

function MarketPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const marketLocation = location ?? state.locations[0];
  const settlement = state.settlements.find((entry) => entry.locationId === state.currentLocationId);
  const relationship = getPlayerMarketRelationship(state, marketLocation);
  const goods = settlement?.market ?? [];
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">PRECIO VIVO // OFERTA × DEMANDA × RIESGO</div><h2>{settlement?.name ?? 'Sin mercado formal'}</h2><p>{settlement ? `Población ${settlement.population} · estabilidad ${settlement.stability.toFixed(0)} · ${location?.factionControl ? `control de ${location.factionControl}` : 'jurisdicción disputada'}` : 'No hay una plaza comercial registrada en este sector.'}</p></div><Badge tone="amber"><CircleDollarSign size={13} /> {formatMoney(state.player.credits)} CR</Badge></div>
    {settlement ? <><div className="demographics-strip">{Object.entries(settlement.demographics ?? {}).map(([role, count]) => <span key={role}><b>{count}</b> {role}</span>)}</div><div className="market-relationship">TRATO LOCAL · REP {relationship.standing ?? 0} · {relationship.affiliated ? 'AFILIACIÓN ACTIVA' : 'SIN AFILIACIÓN'} · COMERCIO R{relationship.commerceRank ?? 0}</div><div className="market-table"><div className="market-row market-head"><span>BIEN / PROCEDENCIA</span><span>STOCK</span><span>DEMANDA</span><span>PRECIO</span><span /></div>{goods.map((listing) => {
      const price = getMarketPrice(listing, marketLocation, undefined, relationship);
      return <div className="market-row" key={listing.itemKey}><div className="good-cell"><div className="market-good-icon"><ShoppingCart size={15} /></div><div><b>{listing.label}</b><small>{listing.category} · ref {listing.itemKey}</small></div></div><span>{listing.stock}</span><span className={listing.demand > listing.supply ? 'demand-high' : ''}>{listing.demand.toFixed(1)}</span><b className="price-cell">{formatMoney(price)} <small>CR</small></b><button className="buy-button" onClick={() => act({ type: 'buy', itemKey: listing.itemKey })} disabled={listing.stock < 1 || state.player.credits < price}>Adquirir</button></div>;
    })}{goods.length === 0 && <div className="empty-state">El asentamiento no tiene mercancía disponible.</div>}</div>
      <div className="market-sell"><div className="subhead"><div><div className="eyebrow">REVENTA / RECUPERACIÓN</div><h3>Objetos negociables</h3></div><Wallet size={17} /></div>{state.player.inventory.length === 0 ? <p>No hay carga para ofrecer.</p> : state.player.inventory.slice(0, 8).map((item) => <div className="sell-row" key={item.id}><span>{item.name} <small>×{item.quantity}</small></span><b>{formatMoney(Math.floor(getMarketPrice({ itemKey: item.subtype, label: item.name, basePrice: item.value, supply: 2, demand: 1, stock: 4, category: item.category }, marketLocation, undefined, relationship) * 0.72 * item.condition / 100))} CR</b><button onClick={() => act({ type: 'sell', itemId: item.id })}>Vender 1</button></div>)}</div>
    </> : <div className="market-empty"><ShoppingCart size={28} /><b>Sin compradores confirmados</b><span>Los campamentos itinerantes cambian de posición. Viaja a un asentamiento para comerciar.</span></div>}
  </div>;
}

function MissionsPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const available = state.missions.filter((mission) => mission.status === 'disponible');
  const active = state.missions.filter((mission) => mission.status === 'activa');
  const resolved = state.missions.filter((mission) => mission.status === 'completada' || mission.status === 'fallida');
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">CONTRATOS NO EXCLUSIVOS // SIN CAMPAÑA CENTRAL</div><h2>Trabajo disponible</h2><p>Aceptar un encargo no bloquea otras formas de vivir en el mundo.</p></div><Badge tone="teal">{active.length} en curso</Badge></div>
    <div className="mission-columns">
      <div><div className="list-heading">SEÑALES ABIERTAS <span>{available.length}</span></div>{available.map((mission) => <MissionCard mission={mission} key={mission.id} actionLabel="Aceptar" act={() => act({ type: 'acceptMission', missionId: mission.id })} />)}{available.length === 0 && <p className="quiet-empty">No hay ofertas nuevas aquí.</p>}</div>
      <div><div className="list-heading">ACTIVOS <span>{active.length}</span></div>{active.map((mission) => <MissionCard mission={mission} key={mission.id} actionLabel={missionIsReady(mission) ? 'Cobrar' : 'En curso'} disabled={!missionIsReady(mission)} act={() => act({ type: 'completeMission', missionId: mission.id })} />)}{active.length === 0 && <p className="quiet-empty">Ningún compromiso vigente.</p>}</div>
    </div>
    {resolved.length > 0 && <div className="resolved-strip">ARCHIVO: {resolved.map((mission) => mission.title).join(' · ')}</div>}
  </div>;
}

function MissionCard({ mission, actionLabel, act, disabled = false }: { mission: GameState['missions'][number]; actionLabel: string; act: () => void; disabled?: boolean }) {
  const target = mission.risk === 'extremo' ? 'danger' : mission.risk === 'alto' ? 'amber' : 'teal';
  const progress = missionProgress(mission);
  const required = missionRequired(mission);
  return <article className="mission-card">
    <div className="mission-top"><Badge tone={target}>{mission.risk}</Badge><span>{mission.source}</span></div>
    <h3>{mission.title}</h3><p>{mission.description}</p>
    <div className="mission-objective"><Crosshair size={13} /> {mission.objective}</div>
    {mission.status === 'activa' && <div className="mission-progress" role="status"><div><span>EVIDENCIA DEL OBJETIVO</span><b>{Math.min(progress, required)} / {required}</b></div><i><span style={{ width: `${percent(progress, required)}%` }} /></i></div>}
    <div className="mission-footer"><span><Wallet size={13} /> {formatMoney(mission.rewardCredits)} CR</span><span>REP +{mission.rewardRep}</span><ActionButton icon={ChevronRight} tone="primary" onClick={act} disabled={disabled}>{actionLabel}</ActionButton></div>
  </article>;
}

function ScarsPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const activeScar = state.scars.find((scar) => scar.id === state.expedition?.scarId);
  const scars = state.scars;
  return <div className="content-panel scars-panel">
    <div className="section-intro"><div><div className="eyebrow">LECTURAS UMBRAL // EXTRACCIÓN NO GARANTIZADA</div><h2>Cicatrices conocidas</h2><p>Los umbrales no son permanentes: el tiempo puede disiparlos, pero su lectura queda archivada.</p></div><ActionButton icon={ScanLine} tone="primary" onClick={() => act({ type: 'scan' })}>Rastrear umbral</ActionButton></div>
    {state.expedition && activeScar && <section className="expedition-console"><div className="expedition-head"><div><div className="eyebrow"><span className="live-dot danger-dot" /> EXPEDICIÓN ACTIVA</div><h3>{activeScar.name}</h3><span className="scar-biome">{activeScar.biomeName ?? activeScar.environment} · {activeScar.dimension}</span></div><Badge tone={activeScar.instability >= 70 ? 'danger' : 'amber'}>{activeScar.instability}% INESTABILIDAD</Badge></div><div className="instability-meter"><span style={{ width: `${activeScar.instability}%` }} /></div><div className="expedition-data"><div><small>VENTANA</small><b>{state.expedition.extractionWindow} acciones</b></div><div><small>HALLAZGOS EN CAMPO</small><b>{state.expedition.collected.length} objetos</b></div><div><small>EVENTOS REGISTRADOS</small><b>{state.expedition.discovered.length}</b></div></div><div className="button-row"><ActionButton icon={Eye} onClick={() => act({ type: 'exploreScar', mode: 'survey' })}>Analizar entorno</ActionButton><ActionButton icon={Backpack} onClick={() => act({ type: 'exploreScar', mode: 'salvage' })}>Recuperar botín</ActionButton><ActionButton icon={Crosshair} onClick={() => act({ type: 'exploreScar', mode: 'hunt' })}>Rastrear fauna</ActionButton><ActionButton icon={Zap} tone="danger" onClick={() => act({ type: 'extract' })}>Extraer ahora</ActionButton></div></section>}
    <div className="scar-list">{scars.map((scar) => {
      const origin = state.locations.find((location) => location.id === scar.originLocationId);
      const species = scar.discovered ? Array.from(new Set(state.creatures.filter((creature) => creature.locationId === scar.id && (creature.discovered || state.knownCreatureIds.includes(creature.id))).map((creature) => creature.species))) : [];
      return <article className={`scar-card ${!isScarAccessible(scar) ? 'collapsed' : ''}`} key={scar.id}>
        <div className="scar-glyph"><span /><i /></div>
        <div className="scar-main">
          <div className="item-title"><h3>{scar.name}</h3><Badge tone={scar.instability >= 70 ? 'danger' : scar.instability >= 40 ? 'amber' : 'teal'}>{scar.state}</Badge></div>
          <p>{scar.discovered ? `${scar.dimension} · ${scar.biomeName ?? scar.environment} · ${scar.anomaly}` : 'Lectura pendiente · geometría y hábitat sin confirmar'}</p>
          <div className="scar-details"><span>Inestabilidad <b>{scar.instability}%</b></span>{scar.discovered ? <><span>Extracción: <b>{scar.extraction}</b></span><span>Ecosistema: {scar.ecosystem}</span><span>Origen: <b>{origin?.discovered ? origin.name : 'sin registro'}</b>{scar.originBiomeName ? ` · ${scar.originBiomeName}` : ''}</span><span>Fauna identificada: <b>{species.length}</b></span></> : <span>Datos del umbral: <b>sin lectura</b></span>}</div>
          <div className="scar-tags">{scar.discovered && <>{scar.resources.slice(0, 3).map((value) => <Badge key={`r-${value}`}>{value}</Badge>)}{scar.technology.slice(0, 2).map((value) => <Badge key={`t-${value}`} tone="amber">{value}</Badge>)}{species.slice(0, 2).map((value) => <Badge key={`c-${value}`}>Fauna: {value}</Badge>)}{scar.hazards.slice(0, 2).map((value) => <Badge key={`h-${value}`} tone="danger">Riesgo: {value}</Badge>)}{scar.apexId && <Badge tone="danger">FIRMA APEX</Badge>}{scar.apexDefeated && <Badge tone="teal">APEX ABATIDA</Badge>}</>}</div>
        </div>
        <div className="scar-actions">{isScarAccessible(scar) && !state.expedition && <ActionButton icon={ChevronRight} tone="primary" onClick={() => act({ type: 'enterScar', scarId: scar.id })}>Cruzar</ActionButton>}<small>{scar.state === 'disipada' ? 'DISIPADA · ARCHIVO' : scar.collapsed ? 'COLAPSADA · ARCHIVO' : scar.discovered ? 'LECTURA DISPONIBLE' : 'SIN LECTURA'}</small></div>
      </article>;
    })}{scars.length === 0 && <div className="empty-state"><Hexagon size={26} /><b>Sin umbrales registrados</b><span>Escanea el horizonte desde el territorio actual. La lectura puede ser falsa.</span></div>}</div>
  </div>;
}

function ProgressionPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const branches = [
    { id: 'combate', name: 'Combate', desc: 'Armas, precisión, pelea, resistencia y tácticas', icon: Crosshair },
    { id: 'infiltracion', name: 'Infiltración', desc: 'Sigilo, intrusión, manipulación y espionaje', icon: Eye },
    { id: 'cibermejoras', name: 'Cibermejoras', desc: 'Implantes, soporte físico y sistemas neuronales', icon: Cpu },
    { id: 'saber_portales', name: 'Saber de portales', desc: 'Anomalías, entidades y tecnología dimensional', icon: Hexagon },
  ] as const;
  const implants = state.player.inventory.filter((item) => item.category === 'ciberware');
  const availableSkills = learnableSkills.filter((offer) => !state.player.skills.some((skill) => skill.name === offer.name));
  const xpToNextLevel = state.player.level * 100;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">FICHA // CRECIMIENTO POR USO Y DECISIÓN</div><h2>Progresión no lineal</h2><p>Los rangos describen práctica; el equipo conserva su peso en cada resolución.</p></div><div className="progression-level"><Badge tone="teal">NIVEL {state.player.level}</Badge><span>{state.player.xp} / {xpToNextLevel} XP</span><i><b style={{ width: `${percent(state.player.xp, xpToNextLevel)}%` }} /></i></div></div>
    <div className="branch-grid">{branches.map(({ id, name, desc, icon: Icon }) => <div className="branch-card" key={id}><div className="branch-icon"><Icon size={17} /></div><b>{name}</b><span>{desc}</span><small>{state.player.skills.filter((skill) => skill.branch === id).length} habilidades</small></div>)}</div>
    <div className="skill-unlocks" aria-label="Especializaciones disponibles">
      {branches.map(({ id, name }) => {
        const offers = availableSkills.filter((skill) => skill.branch === id);
        return <section className="skill-unlock-branch" key={id}><div className="skill-unlock-head"><b>{name}</b><span>{offers.length} nodos abiertos</span></div>
          {offers.length ? offers.map((skill) => <div className="skill-unlock-row" key={skill.name}><div><b>{skill.name}</b><small>{skill.description}</small></div><ActionButton icon={Plus} onClick={() => act({ type: 'learnSkill', name: skill.name })} disabled={state.player.credits < SKILL_UNLOCK_COST || Boolean(state.expedition)}>Aprender · {SKILL_UNLOCK_COST} CR</ActionButton></div>) : <p className="unlock-empty">Todas las aptitudes de esta rama están adquiridas.</p>}
        </section>;
      })}
    </div>
    <div className="subhead skill-heading"><div><div className="eyebrow">APTITUDES REGISTRADAS</div><h3>Entrenamiento</h3></div><Badge tone="amber">25 CR / sesión</Badge></div>
    <div className="skill-list">{state.player.skills.map((skill) => <div className="skill-row" key={skill.id}><div className="skill-symbol"><Activity size={15} /></div><div className="skill-copy"><b>{skill.name}</b><span>{skill.description}</span></div><div className="skill-rank"><small>RANGO</small><b>{skill.rank}</b><i>{skill.xp} XP</i></div><ActionButton icon={ChevronRight} onClick={() => act({ type: 'train', skillId: skill.id })} disabled={state.player.credits < 25}>Entrenar</ActionButton></div>)}</div>
    <div className="subhead skill-heading"><div><div className="eyebrow">CAPACIDAD CORPORAL {state.player.cyberwareLoad}/{state.player.cyberwareLimit}</div><h3>Implantes disponibles</h3></div><Cpu size={18} /></div>
    {implants.length > 0 ? implants.map((item) => <div className="implant-row" key={item.id}><div><b>{item.name}</b><span>{item.description} · {Object.entries(item.stats).filter(([key]) => ['fuerza', 'reflejos', 'ingenio', 'temple', 'sintonia', 'radiation'].includes(key)).map(([key, value]) => `+${value} ${key}`).join(' · ')}</span></div><ActionButton icon={Plus} tone="primary" onClick={() => act({ type: 'installCyberware', itemId: item.id })}>Instalar</ActionButton></div>) : <div className="quiet-empty">No llevas implantes sin instalar. Los puestos del mercado pueden ofrecer hardware compatible.</div>}
    {state.player.installedCyberware.length > 0 && <div className="installed-list"><b>INTEGRADOS</b>{state.player.installedCyberware.map((item) => <Badge key={item.id} tone="teal">{item.name}</Badge>)}</div>}
  </div>;
}

function RightRail({ state, onPanel, act }: { state: GameState; onPanel: (panel: PanelId) => void; act: (action: GameAction) => void }) {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const recentEvents = [...state.events].slice(-4).reverse();
  const contacts = state.npcs.filter((npc) => npc.alive && npc.locationId === state.currentLocationId).slice(0, 4);
  const nearestScar = state.scars.find((scar) => isScarAccessible(scar) && scar.discovered);
  return <aside className="right-rail">
    <section className="signal-card panel-card"><div className="signal-head"><div><div className="section-overline">SEÑAL DE UMBRAL</div><b>{nearestScar?.name ?? 'Sin lectura activa'}</b></div><div className={`signal-icon ${nearestScar && nearestScar.instability > 65 ? 'hot' : ''}`}><Radio size={16} /></div></div>{nearestScar ? <><div className="signal-line"><span>INESTABILIDAD</span><b>{nearestScar.instability}%</b></div><div className="mini-meter"><i style={{ width: `${nearestScar.instability}%` }} /></div><span className="signal-sub">{nearestScar.dimension} · {nearestScar.state}</span><button className="text-link" onClick={() => onPanel('cicatrices')}>ABRIR INFORME <ChevronRight size={12} /></button></> : <><p className="signal-empty">No hay lecturas verificadas en tu registro.</p><button className="text-link" onClick={() => act({ type: 'scan' })}>ESCANEAR SECTOR <ChevronRight size={12} /></button></>}</section>
    <section className="right-card panel-card"><div className="section-overline">SECTOR ACTUAL <span>2184</span></div><h3>{location?.name ?? 'Sin coordenadas'}</h3><p>{location?.description ?? 'El registro del sector no está disponible.'}</p><div className="terrain-details"><span><MapPin size={13} />{location?.environment ?? 'desconocido'}</span><span><Activity size={13} />riesgo {location?.danger ?? 0}/10</span></div><button className="sector-link" onClick={() => onPanel('mapa')}>Abrir mapa <ChevronRight size={13} /></button></section>
    <section className="world-pulse panel-card"><div className="section-overline">MUNDO EN MOVIMIENTO <span className="pulse-dot" /></div>{recentEvents.length > 0 ? recentEvents.map((event) => <div className="pulse-event" key={event.id}><span className={`pulse-type ${event.kind}`} /><div><b>{event.title}</b><p>{event.description}</p></div></div>) : <p className="signal-empty">Aún no hay cambios fuera de tu registro.</p>}<button className="text-link" onClick={() => onPanel('mundo')}>VER BITÁCORA <ChevronRight size={12} /></button></section>
    <section className="contacts-card panel-card"><div className="section-overline">CONTACTOS PRESENTES <span>{contacts.length}</span></div>{contacts.length ? contacts.map((npc) => <div className="contact-row" key={npc.id}><div className="contact-avatar"><UserRound size={14} /></div><div title={npc.visualDescription ?? npc.behavior}><b>{npc.name}</b><span>{npc.role} · disposición {npc.disposition}</span><small className="contact-summary">{npc.visualDescription ?? npc.behavior}</small></div><button title={`Hablar con ${npc.name}`} onClick={() => act({ type: 'interactNpc', npcId: npc.id, approach: 'conversar' })}><MessageSquare size={14} /></button></div>) : <p className="signal-empty">Nadie con un registro de contacto está aquí.</p>}</section>
    <div className="right-footer"><span><span className="save-led" /> ESTADO LOCAL</span><span>AUTOGUARDADO ACTIVO</span></div>
  </aside>;
}

function SettingsModal({ state, presentation, onClose, onUpdate, onNew, onExport, onImport }: {
  state: GameState; presentation: PresentationState; onClose: () => void; onUpdate: (settings: PresentationState['narratorSettings']) => void; onNew: () => void; onExport: () => void; onImport: (file: File) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [testStatus, setTestStatus] = useState('');
  const settings = presentation.narratorSettings;
  const update = (patch: Partial<PresentationState['narratorSettings']>) => onUpdate({ ...settings, ...patch });
  const checkEndpoint = async () => {
    setTestStatus('Consultando servidor local…');
    try {
      const response = await fetch(`${settings.baseUrl.replace(/\/$/, '')}/models`, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json() as { data?: Array<{ id?: string }> };
      const model = payload.data?.[0]?.id;
      setTestStatus(model ? `Enlace válido · modelo detectado: ${model}` : 'Enlace válido · configura el identificador de modelo.');
      if (model && !settings.model.trim()) update({ model });
    } catch (error) {
      setTestStatus(`Sin respuesta. Verifica LM Studio, CORS y la URL. ${error instanceof Error ? error.message : ''}`);
    }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><header><div><div className="eyebrow">PREFERENCIAS LOCALES</div><h2 id="settings-title">Enlace de narrador y partida</h2></div><button className="icon-button" onClick={onClose} aria-label="Cerrar configuración"><X size={18} /></button></header>
    <div className="settings-section"><div className="settings-section-title"><Sparkles size={16} /><div><b>Narrador IA (opcional)</b><span>El motor fija el resultado; el modelo añade ambiente sin reemplazarlo.</span></div></div><label className="toggle-row"><span>Narrador LM Studio</span><input type="checkbox" checked={settings.mode === 'lmstudio' && settings.enabled} onChange={(event) => update({ mode: event.target.checked ? 'lmstudio' : 'local', enabled: event.target.checked })} /><i /></label><label className="field-label" htmlFor="lm-url">API compatible local</label><input id="lm-url" value={settings.baseUrl} onChange={(event) => update({ baseUrl: event.target.value })} placeholder="http://localhost:1234/v1" /><label className="field-label" htmlFor="lm-model">Identificador del modelo</label><input id="lm-model" value={settings.model} onChange={(event) => update({ model: event.target.value })} placeholder="modelo-local" /><div className="settings-actions"><button className="secondary-button" onClick={() => void checkEndpoint()}><Radio size={14} /> Probar /models</button>{testStatus && <span className="test-status">{testStatus}</span>}</div><p className="settings-note">El endpoint debe aceptar solicitudes desde este navegador (CORS habilitado). La prosa IA es una coda sensorial: no cambia estadísticas, inventario ni resultados. Sin conexión, el modo local mantiene la partida jugable.</p></div>
    <div className="settings-section"><div className="settings-section-title"><Download size={16} /><div><b>Respaldo de partida</b><span>El guardado principal queda en IndexedDB de este navegador.</span></div></div><div className="settings-actions"><button className="secondary-button" onClick={onExport}><Download size={14} /> Exportar JSON</button><button className="secondary-button" onClick={() => fileInput.current?.click()}><Upload size={14} /> Importar JSON</button><input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.currentTarget.value = ''; }} /></div></div>
    <div className="settings-bottom"><span>Semilla · {state.seed} · Día {state.day} · tick {state.tick}</span><button className="danger-link" onClick={onNew}>Borrar y comenzar otra partida</button></div>
  </section></div>;
}

function CommandDock({ onSubmit, busy }: { onSubmit: (text: string) => void; busy: boolean }) {
  const [command, setCommand] = useState('');
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const text = command.trim();
    if (!text || busy) return;
    onSubmit(text);
    setCommand('');
  };
  return <div className="command-dock"><div className="command-hint"><Terminal size={14} /><span>COMANDO / INTENCIÓN</span><small>El motor valida toda consecuencia</small></div><form onSubmit={submit}><span className="prompt-symbol">&gt;_</span><input value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Escribe: escanear, explorar, extraer, descansar…" aria-label="Comando del juego" disabled={busy} /><button type="submit" disabled={!command.trim() || busy}>{busy ? <Activity size={16} className="spin" /> : <ChevronRight size={17} />}<span>EJECUTAR</span></button></form></div>;
}

function PanelView({ state, selectedPanel, act }: { state: GameState; selectedPanel: PanelId; act: (action: GameAction) => void }) {
  switch (selectedPanel) {
    case 'mundo': return <WorldPanel state={state} />;
    case 'inventario': return <InventoryPanel state={state} act={act} />;
    case 'mapa': return <MapPanel state={state} act={act} />;
    case 'bestiario': return <BestiaryPanel state={state} act={act} />;
    case 'facciones': return <FactionsPanel state={state} act={act} />;
    case 'mercado': return <MarketPanel state={state} act={act} />;
    case 'misiones': return <MissionsPanel state={state} act={act} />;
    case 'cicatrices': return <ScarsPanel state={state} act={act} />;
    case 'progresion': return <ProgressionPanel state={state} act={act} />;
  }
}

export function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const [presentation, setPresentation] = useState<PresentationState>(() => createDefaultPresentationState());
  const backupInputRef = useRef<HTMLInputElement>(null);
  const creationLockRef = useRef(false);
  const presentationStoredRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [presentationReady, setPresentationReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveState, setSaveState] = useState<'loading' | 'saved' | 'saving' | 'error'>('loading');
  const [savedExists, setSavedExists] = useState(false);
  const [lastRoll, setLastRoll] = useState<ActionOutcome['roll']>();
  const location = useMemo(() => game?.locations.find((entry) => entry.id === game.currentLocationId), [game]);

  useEffect(() => {
    let active = true;
    const storedPreferences = readPresentationPreferences();
    setPresentation(storedPreferences.value);
    presentationStoredRef.current = storedPreferences.hasStored;
    void loadGame().then((loaded) => {
      if (!active) return;
      let nextPresentation = storedPreferences.value;
      if (!storedPreferences.hasStored && loaded?.legacyPresentation) {
        nextPresentation = restoreLegacyPresentation(loaded.legacyPresentation);
        presentationStoredRef.current = true;
      }
      setPresentation(nextPresentation);
      setPresentationReady(true);
      setGame(loaded?.state ?? null);
      setSavedExists(Boolean(loaded));
      setLoading(false);
      setSaveState(loaded ? 'saved' : 'loading');
    }).catch((error: unknown) => {
      if (!active) return;
      setPresentationReady(true);
      setLoadError(error instanceof Error ? error.message : 'No se pudo abrir el guardado local.');
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!presentationReady || !presentationStoredRef.current) return;
    writePresentationPreferences(presentation);
  }, [presentation, presentationReady]);

  useEffect(() => {
    if (!game) return;
    setSaveState('saving');
    void saveGame(game).then(() => {
      setSaveState('saved');
      setSavedExists(true);
    }).catch((error: unknown) => {
      setSaveState('error');
      setToast(error instanceof Error ? error.message : 'No se pudo guardar la partida.');
    });
  }, [game]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const changePanel = useCallback((selectedPanel: PanelId) => {
    presentationStoredRef.current = true;
    setPresentation((current) => ({ ...current, selectedPanel }));
  }, []);

  const createNew = useCallback(async (name: string, profession: string, seed: string) => {
    if (creationLockRef.current) return;
    creationLockRef.current = true;
    setCreating(true);
    try {
      const character = createCharacter(name, profession, seed.trim());
      const { createInitialWorld } = await import('../generation/generators');
      const created = createInitialWorld(seed.trim(), character);
      if (!created.journal.length) created.journal = [{ id: 'opening', tick: 0, timeLabel: `Día ${created.day} · ${String(created.hour).padStart(2, '0')}:00`, kind: 'narracion', text: `${created.player.name} revisa el cierre del equipo en ${created.locations.find((entry) => entry.id === created.currentLocationId)?.name ?? 'el refugio'}. Una lectura de Cicatriz llega con dos coordenadas incompletas.`, tags: ['Inicio de partida'] }];
      setGame(created);
      setLoadError('');
      setToast('Partida iniciada. El mundo guardará cada cambio localmente.');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No se pudo crear el mundo.');
    } finally {
      creationLockRef.current = false;
      setCreating(false);
    }
  }, []);

  const act = useCallback(async (action: GameAction) => {
    if (!game || busy || game.player.health <= 0) return;
    setBusy(true);
    try {
      const { performGameAction } = await import('../application/actions');
      const outcome = performGameAction(game, action);
      setLastRoll(outcome.roll);
      const next = outcome.state;
      if (next.tick === game.tick) {
        if (outcome.heading === 'Acción bloqueada') setToast(outcome.narrative);
        return;
      }
      // Commit deterministic mechanics first: the autosave effect runs before any remote narration await.
      setGame(next);
      const narration = await narrateOutcome(outcome, next, presentation.narratorSettings);
      if (narration.source === 'lmstudio') {
        setGame((current) => {
          if (!current || current.tick !== next.tick) return current;
          const timeLabel = `Día ${current.day} · ${String(current.hour).padStart(2, '0')}:00`;
          const scene = { id: `lm-narration-${current.seed}-${current.tick}`, tick: current.tick, timeLabel, kind: 'narracion' as const, text: narration.text, tags: ['Coda · LM Studio'] };
          return { ...current, journal: [...current.journal, scene].slice(-180) };
        });
      }
      if (narration.warning) setToast(narration.warning);
      else if (outcome.heading === 'Acción bloqueada') setToast(outcome.narrative);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'La acción no pudo resolverse.');
    } finally {
      setBusy(false);
    }
  }, [game, busy, presentation.narratorSettings]);

  const submitCommand = useCallback((text: string) => {
    const panel = parsePanelNavigation(text);
    if (panel) {
      changePanel(panel);
      return;
    }
    void act({ type: 'command', text });
  }, [act, changePanel]);

  const updateNarratorSettings = useCallback((narratorSettings: PresentationState['narratorSettings']) => {
    presentationStoredRef.current = true;
    setPresentation((current) => ({ ...current, narratorSettings }));
  }, []);

  const newGame = useCallback(() => {
    if (!window.confirm('Esto reemplazará la partida local actual. Exporta un respaldo si quieres conservarla. ¿Continuar?')) return;
    void deleteGame().then(() => { setGame(null); setSavedExists(false); setLastRoll(undefined); setSettingsOpen(false); setSaveState('loading'); }).catch((error: unknown) => setToast(error instanceof Error ? error.message : 'No se pudo borrar la partida.'));
  }, []);

  const importFile = useCallback((file: File) => {
    void importGame(file).then((loaded) => {
      setGame(loaded.state);
      if (!presentationStoredRef.current && loaded.legacyPresentation) {
        presentationStoredRef.current = true;
        setPresentation(restoreLegacyPresentation(loaded.legacyPresentation));
      }
      setSavedExists(true);
      setSettingsOpen(false);
      setToast('Respaldo importado y guardado en este navegador.');
    }).catch((error: unknown) => setToast(error instanceof Error ? error.message : 'No se pudo importar el respaldo.'));
  }, []);

  const backupPicker = <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) importFile(file); event.currentTarget.value = ''; }} />;
  const openBackupPicker = () => backupInputRef.current?.click();

  if (loading) return <div className="boot-screen"><div className="boot-symbol"><img src="/scar-mark.svg" alt="" /></div><span>RECUPERANDO ESTADO LOCAL</span><div className="boot-line"><i /></div></div>;
  if (!game) return <>{backupPicker}<CreationScreen onCreate={createNew} onImport={openBackupPicker} savedExists={savedExists} error={loadError} creating={creating} /></>;
  if (game.player.health <= 0) return <>{backupPicker}<div className="death-screen"><img src="/scar-mark.svg" alt="" /><div className="eyebrow">SEÑAL BIOMÉTRICA // SIN RESPUESTA</div><h1>El umbral<br /><em>cobró su precio.</em></h1><p>{game.player.name} llegó a integridad cero. La última acción y el registro de muerte quedaron guardados localmente.</p><div className="death-actions"><ActionButton icon={Download} onClick={() => exportGame(game)}>Exportar registro</ActionButton><ActionButton icon={Upload} onClick={openBackupPicker}>Importar respaldo</ActionButton><ActionButton icon={Plus} tone="primary" onClick={newGame}>Iniciar otra partida</ActionButton></div></div></>;

  return <div className="game-shell">
    <header className="topbar">
      <div className="brand-lockup compact"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE CICATRICES</span></div></div>
      <div className="top-divider" />
      <div className="top-location"><span className="location-mark"><MapPin size={15} /></span><div><small>POSICIÓN</small><b>{location?.name ?? 'SECTOR INDEFINIDO'}</b></div><span className="top-region">{location?.region}</span></div>
      <div className="top-status"><div className="time-status"><Clock3 size={14} /><span>DÍA {String(game.day).padStart(2, '0')} · {String(game.hour).padStart(2, '0')}:00</span></div><div className="save-status"><span className={`save-led ${saveState === 'error' ? 'error' : ''}`} />{saveState === 'saving' ? 'GUARDANDO' : saveState === 'error' ? 'ERROR DE GUARDADO' : 'ESTADO GUARDADO'}</div></div>
      <button className="icon-button top-icon" title="Exportar partida" onClick={() => exportGame(game)}><Download size={16} /></button>
      <button className="icon-button top-icon" title="Configuración y respaldos" onClick={() => setSettingsOpen(true)}><Settings size={17} /></button>
    </header>
    <div className="game-layout">
      <PlayerRail state={game} selectedPanel={presentation.selectedPanel} onPanel={changePanel} />
      <main className="main-column">
        <div className="main-heading"><div><div className="eyebrow"><span className="scan-light" /> SISTEMA DE CAMPO // {String(game.tick).padStart(4, '0')}</div><h1>{panelTitles[presentation.selectedPanel]}</h1></div><div className="main-heading-actions"><Badge tone="teal">{game.player.profession}</Badge>{game.expedition && <Badge tone="danger"><span className="live-dot danger-dot" /> EXPEDICIÓN ACTIVA</Badge>}</div></div>
        <div className="main-panel"><PanelView state={game} selectedPanel={presentation.selectedPanel} act={(action) => void act(action)} /></div>
        {lastRoll && <div className={`last-roll ${lastRoll.success ? 'success' : 'failure'}`}><div className="roll-icon"><Crosshair size={15} /></div><div><small>RESOLUCIÓN DEL MOTOR · {lastRoll.label}</small><b>{lastRoll.total} <i>vs</i> {lastRoll.target} <span>{lastRoll.success ? 'ÉXITO' : 'FALLO'}</span></b></div><button onClick={() => setLastRoll(undefined)} aria-label="Cerrar resultado"><X size={14} /></button></div>}
        <div className="quick-actions"><span>ACCIONES DIRECTAS</span>{game.expedition ? <><button onClick={() => void act({ type: 'exploreScar', mode: 'survey' })}><Eye size={14} />Analizar</button><button onClick={() => void act({ type: 'exploreScar', mode: 'salvage' })}><Backpack size={14} />Recuperar</button><button className="extract-quick" onClick={() => void act({ type: 'extract' })}><Zap size={14} />Extraer</button></> : <><button onClick={() => void act({ type: 'scan' })}><ScanLine size={14} />Escanear Cicatriz</button><button onClick={() => void act({ type: 'scout' })}><MapIcon size={14} />Explorar ruta</button><button onClick={() => void act({ type: 'forage' })}><Hexagon size={14} />Buscar recursos</button><button onClick={() => void act({ type: 'wait' })}><Clock3 size={14} />Esperar / recuperar</button></>}</div>
        <CommandDock onSubmit={submitCommand} busy={busy} />
        <footer className="main-footer"><span>EL MOTOR RESUELVE · EL NARRADOR DESCRIBE</span><span>SEMILLA {game.seed} // GUARDADO LOCAL</span></footer>
      </main>
      <RightRail state={game} onPanel={changePanel} act={(action) => void act(action)} />
    </div>
    {settingsOpen && <SettingsModal state={game} presentation={presentation} onClose={() => setSettingsOpen(false)} onUpdate={updateNarratorSettings} onNew={newGame} onExport={() => exportGame(game)} onImport={importFile} />}
    {toast && <div className="toast-message" role="status"><Bell size={15} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Cerrar aviso"><X size={14} /></button></div>}
    <nav className="mobile-bottom-nav" aria-label="Sistemas del juego">{panels.map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} onClick={() => changePanel(id)} className={presentation.selectedPanel === id ? 'active' : ''}><Icon size={17} /><span>{label}</span></button>)}</nav>
  </div>;
}
