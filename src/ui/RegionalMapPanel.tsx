import { useState } from 'react';
import { ChevronRight, MapPin, Plus, UserRound, X } from 'lucide-react';
import type { GameState, Location } from '../engine/types';
import type { GameAction } from '../engine/actions';
import { getChunkMapEntries, chunkMapPosition, getChunkCoordinateBounds, getFrontierMapCoordinates } from '../world/chunkMap';
import { getKnownLocations } from '../world/chunkQueries';

type LucideComponent = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

function UiBadge({ children, tone = '' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function ActionButton({ children, onClick, icon: Icon, tone = '', disabled = false, title }: { children: React.ReactNode; onClick: () => void; icon?: LucideComponent; tone?: string; disabled?: boolean; title?: string }) {
  return <button type="button" className={`action-button ${tone}`} disabled={disabled} onClick={onClick} title={title || undefined} aria-label={title || undefined}>
    {Icon && <Icon size={14} />}{children}
  </button>;
}

interface RegionalMapPanelProps {
  state: GameState;
  act: (action: GameAction) => void;
  setScope: (scope: 'local' | 'regional') => void;
}

export function RegionalMapPanel({ state, act, setScope }: RegionalMapPanelProps) {
  const [baseOpen, setBaseOpen] = useState(false);
  const locations = getKnownLocations(state);
  const current = state.locations.find((entry) => entry.id === state.currentLocationId);
  const activeLocationIds = new Set(state.locations.map((entry) => entry.id));
  const entries = getChunkMapEntries(state);
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const activeEntry = entries.find((entry) => entry.active);
  const frontierCells = getFrontierMapCoordinates(entries, activeEntry ? { x: activeEntry.x, y: activeEntry.y } : undefined);
  const bounds = getChunkCoordinateBounds([...entries, ...frontierCells], 0);
  const positionedEntries = entries.map((entry) => ({ entry, ...chunkMapPosition(entry, bounds) }));
  const positionedFrontier = frontierCells.map((coordinate) => ({ coordinate, ...chunkMapPosition(coordinate, bounds) }));
  const coordinatesByLocation = new Map<string, { x: number; y: number }>();
  for (const location of locations) {
    const entry = location.chunkId ? entryById.get(location.chunkId) : undefined;
    coordinatesByLocation.set(location.id, entry ? { x: entry.x, y: entry.y } : { x: location.chunkX ?? 0, y: location.chunkY ?? 0 });
  }
  const seenLinks = new Set<string>();
  const links: Array<{ from: { x: number; y: number }; to: { x: number; y: number } }> = [];
  for (const location of locations) {
    const from = coordinatesByLocation.get(location.id);
    if (!from) continue;
    for (const targetId of location.connections) {
      const to = coordinatesByLocation.get(targetId);
      if (!to || (from.x === to.x && from.y === to.y)) continue;
      const key = [`${from.x},${from.y}`, `${to.x},${to.y}`].sort().join('|');
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      links.push({ from, to });
    }
  }
  const canReach = (locationId: string) => Boolean(current && !state.expedition && locationId !== current.id && (current.connections.length === 0 || current.connections.includes(locationId)));

  if (baseOpen) {
    return <BaseMenuInline state={state} act={act} onClose={() => setBaseOpen(false)} />;
  }

  const activeCount = entries.filter((entry) => entry.active).length;
  const archivedCount = entries.filter((entry) => !entry.active).length;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">SECTOR / RED DE RUTAS</div><h2>{current?.region ?? 'Territorio sin cartografiar'}</h2><p>Mapa por coordenadas reales de chunk: solo el chunk activo está materializado ({activeCount}); {archivedCount} chunks inactivos conservan su resumen y se restauran al viajar.</p></div><div className="map-controls"><div className="map-scope-switch" role="group" aria-label="Alcance del mapa"><button type="button" aria-pressed={false} onClick={() => setScope('local')}>Ciudad</button><button type="button" className="active" aria-pressed={true}>Rutas</button></div><UiBadge tone="teal">{locations.filter((entry) => entry.discovered).length} / {locations.length} sectores</UiBadge><ActionButton icon={Plus} tone="primary" onClick={() => act({ type: 'scout' })}>Explorar frontera</ActionButton><ActionButton icon={UserRound} tone="primary" disabled={Boolean(state.expedition)} onClick={() => setBaseOpen(true)}>Base</ActionButton></div></div>
    <div className="regional-map-scroll" role="region" aria-label="Mapa de chunks por coordenadas" tabIndex={0}>
      <div className="sector-map coordinate-map" style={{ minWidth: `${Math.max(320, bounds.width * 96)}px`, height: `${Math.max(345, bounds.height * 88)}px` }}>
        <div className="map-grid" />
        <div className="map-scanline" />
        <svg className="map-connections" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{links.map(({ from, to }, index) => { const a = chunkMapPosition(from, bounds); const b = chunkMapPosition(to, bounds); return <line key={`chunk-link-${index}`} x1={a.left} y1={a.top} x2={b.left} y2={b.top} />; })}</svg>
        {positionedFrontier.map(({ coordinate, left, top }) => <div className="map-node frontier unknown" key={`frontier-${coordinate.x}:${coordinate.y}`} style={{ left: `${left}%`, top: `${top}%` }} title={`Frontera sin explorar · chunk [${coordinate.x}, ${coordinate.y}]`} aria-hidden="true">
          <span className="node-point" /><span className="node-label">FRONTERA SIN CARTOGRAFIAR</span><span className="node-coords">[{coordinate.x}, {coordinate.y}]</span>
        </div>)}
        {positionedEntries.map(({ entry, left, top }) => {
          const isCurrent = entry.current && entry.active;
          const locationId = entry.locationId;
          const reachable = Boolean(locationId && canReach(locationId));
          const routeLabel = state.expedition ? 'extracción necesaria' : isCurrent ? 'posición actual' : reachable ? 'ruta disponible' : 'fuera de ruta';
          const chunkLabel = entry.active ? 'chunk activo' : 'chunk archivado';
          return <button key={entry.id} className={`map-node ${isCurrent ? 'current' : ''} ${entry.discovered ? 'discovered' : 'unknown'} ${reachable ? 'reachable' : 'unavailable'} ${entry.active ? 'active-chunk' : 'archived-chunk'}`} style={{ left: `${left}%`, top: `${top}%` }} onClick={() => { if (locationId) act({ type: 'travel', locationId }); }} title={`${entry.name} · ${entry.region} · ${entry.environment ?? 'entorno desconocido'}${entry.biomeName ? ` (${entry.biomeName})` : ''} · peligro ${entry.danger}/10 · ${chunkLabel} [${entry.x}, ${entry.y}] · ${routeLabel}`} aria-label={`${entry.discovered ? entry.name : 'Sector sin lectura'} · chunk [${entry.x}, ${entry.y}] · ${chunkLabel} · ${routeLabel}`} disabled={!reachable}>
            <span className="node-point" /><span className="node-label">{entry.discovered ? entry.name : 'SECTOR SIN LECTURA'}</span><span className="node-coords">[{entry.x}, {entry.y}] · {entry.active ? 'ACTIVO' : 'ARCHIVO'}</span><span className="node-risk">R-{entry.danger}{entry.environment ? ` · ${entry.environment}` : ''}</span>
          </button>;
        })}
        <div className="map-axis axis-x">CHUNKS // X {bounds.minX} a {bounds.maxX}</div><div className="map-axis axis-y">Y {bounds.minY} a {bounds.maxY} · DÍA {String(state.day).padStart(2, '0')}</div>
      </div>
    </div>
    <div className="location-list scroll-region" role="region" aria-label="Sectores registrados" tabIndex={0}>{locations.map((entry) => {
      const chunkEntry = entry.chunkId ? entryById.get(entry.chunkId) : undefined;
      const isCurrent = entry.id === current?.id;
      const archived = !activeLocationIds.has(entry.id);
      const reachable = canReach(entry.id);
      const summary = chunkEntry?.summary;
      const connectionNames = entry.connections.map((id) => locations.find((candidate) => candidate.id === id)?.name ?? id);
      return <div className={`location-row ${isCurrent ? 'current' : ''}`} key={entry.id}>
        <div className="location-symbol"><MapPin size={15} /></div>
        <div className="location-data">
          <b>{entry.discovered ? entry.name : 'Sector no inspeccionado'}</b>
          <span>{entry.region} · {entry.environment}{entry.discovered && entry.biomeName ? ` · ${entry.biomeName}` : ''} · riesgo {entry.danger}/10 · chunk [{entry.chunkX ?? 0}, {entry.chunkY ?? 0}]</span>
          <span>{archived ? 'ARCHIVADO · resumen persistente, se restaura al viajar' : 'ACTIVO · materializado'} · población {summary?.population ?? 0} · asentamientos {summary?.settlementCount ?? 0} · cicatrices {summary?.activeScarCount ?? 0} · conexiones {entry.connections.length}{connectionNames.length ? `: ${connectionNames.join(', ')}` : ''}</span>
        </div>
        <div className="location-status regional-status">{isCurrent ? <UiBadge tone="teal">POSICIÓN</UiBadge> : archived ? <><UiBadge tone="amber">ARCHIVO</UiBadge>{reachable && <ActionButton icon={ChevronRight} onClick={() => act({ type: 'travel', locationId: entry.id })}>Restaurar y viajar</ActionButton>}</> : reachable ? <ActionButton icon={ChevronRight} onClick={() => act({ type: 'travel', locationId: entry.id })}>Cruzar</ActionButton> : <span>{state.expedition ? 'EXTRAE PRIMERO' : 'FUERA DE RUTA'}</span>}</div>
      </div>;
    })}</div>
    {Boolean(current?.buildings?.length) && <section className="structure-section"><div className="subhead"><div><div className="eyebrow">PLANO DEL SECTOR</div><h3>Instalaciones registradas</h3></div><UiBadge>{current?.buildings.length} estructuras</UiBadge></div><div className="structure-list">{current?.buildings.map((building) => <article className="structure-card" key={building.id}><div><b>{building.name}</b><span>{building.type} · {building.era.replace('precolapso', 'precolapso').replace('reconstruccion', 'reconstrucción')}</span><p>{building.description}</p><small>{building.services.join(' · ')}{building.factionControl ? ` · control: ${building.factionControl}` : ''}</small></div><strong>{building.condition}%</strong></article>)}</div></section>}
  </div>;
}

function BaseMenuInline({ state, act, onClose }: { state: GameState; act: (action: GameAction) => void; onClose: () => void }) {
  const knownLocations = getKnownLocations(state);
  const activeLocationIds = new Set(state.locations.map((entry) => entry.id));
  const isHome = Boolean(state.homeBaseId);
  const home = state.homeBaseId ? knownLocations.find((entry) => entry.id === state.homeBaseId) : undefined;
  const outposts = (state.outposts ?? []).map((id) => knownLocations.find((entry) => entry.id === id)).filter((post): post is Location => Boolean(post));
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="settings-modal base-modal" role="dialog" aria-modal="true" aria-labelledby="base-title"><header><div><div className="eyebrow">BASE // PUESTOS AVANZADOS</div><h2 id="base-title">Sistema de Base y Puestos</h2></div><button className="icon-button" onClick={onClose} aria-label="Cerrar menú de base"><X size={18} /></button></header>
    <div className="base-section">
      <div className="base-card">
        <div className="base-header">{isHome ? <><span style={{ color: 'var(--teal)' }}>●</span> BASE PRINCIPAL</> : <><span style={{ color: 'var(--muted)' }}>○</span> SIN BASE PRINCIPAL</>}</div>
        {home ? <div><b>{home.name}</b><span>{home.region} · riesgo {home.danger}/10 · {activeLocationIds.has(home.id) ? 'sector activo' : 'sector archivado (se restaura al viajar)'}</span><p>{home.description}</p></div> : <p>No hay una base principal establecida. Ve al mapa local y selecciona «Establecer como base» en tu ubicación actual.</p>}
        {isHome && <div className="base-actions"><button type="button" onClick={() => { act({ type: 'travelToHomeBase' }); onClose(); }}><MapPin size={14} /> Viajar rápido a la base</button></div>}
      </div>
      <div className="base-card">
        <div className="base-header">PUESTOS AVANZADOS ({outposts.length})</div>
        {outposts.length === 0 ? <p>No hay puestos avanzados reclamados. En el mapa local, selecciona «Reclamar como puesto» en una ubicación.</p> : <div className="outpost-list">{outposts.map((post) => <div key={post.id} className="outpost-row"><div><b>{post.name}</b><span>{post.region} · riesgo {post.danger}/10 · {activeLocationIds.has(post.id) ? 'sector activo' : 'sector archivado'}</span></div><div className="outpost-actions"><button type="button" onClick={() => { act({ type: 'manageOutpost', locationId: post.id }); onClose(); }}>Gestionar</button><button type="button" onClick={() => { act({ type: 'travel', locationId: post.id }); onClose(); }}>Viajar</button></div></div>)}</div>}
      </div>
    </div></section></div>;
}

export default RegionalMapPanel;
