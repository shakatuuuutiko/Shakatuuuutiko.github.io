import { useState, type ReactNode } from 'react';
import { Activity, BookOpen, Clock3, Crosshair, Eye, Heart, MapPin, Zap, Hexagon } from 'lucide-react';
import type { GameState } from '../engine/types';
import type { GameAction } from '../engine/actions';
import { MAX_BEAST_POWERS } from '../engine/types';
import { ATTRIBUTE_LABELS, getBondedCreatureCapacity } from '../engine/attributes';
import { getCreatureAffinityAttribute, getCreatureBondSupportBonus } from '../engine/creatureSupport';

function percent(value: number, max: number): number {
  return Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
}

function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function ActionButton({ children, onClick, icon: Icon, tone = '', disabled = false, title }: {
  children: ReactNode; onClick: () => void; icon?: typeof Heart; tone?: string; disabled?: boolean; title?: string;
}) {
  return <button type="button" className={`action-button ${tone}`} onClick={onClick} disabled={disabled} title={title}>
    {Icon && <Icon size={15} strokeWidth={1.8} />}<span>{children}</span>
  </button>;
}

function BioGlyph() { return <><span /><i /><b /></>; }

function AnatomyTree({ nodes, depth = 0 }: { nodes: NonNullable<GameState['creatures'][number]['anatomy']>; depth?: number }) {
  if (depth > 12 || nodes.length === 0) return null;
  return <ul className="anatomy-tree">{nodes.map((node) => <li key={node.id}><span><b>{node.name} ×{node.quantity}</b> · {node.function}{node.exotic && <Badge tone="amber">EXÓTICA</Badge>}</span>{node.children.length > 0 && <AnatomyTree nodes={node.children} depth={depth + 1} />}</li>)}</ul>;
}

function searchText(creature: GameState['creatures'][number]): string {
  return [creature.name, creature.species, creature.variant, creature.subvariant, creature.tertiaryVariant, creature.size, creature.category, creature.lineage, creature.lineageTier, creature.origin, creature.biomeName, creature.environment, creature.behavior, creature.ecology, ...creature.abilities, ...creature.traits, ...creature.weaknesses, ...creature.resources]
    .filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isMedical(item: GameState['player']['inventory'][number]): boolean {
  return item.category === 'consumible'
    && !item.subtype.includes('municion') && !item.subtype.includes('celda')
    && ((item.stats.heal ?? 0) > 0 || item.properties.some((property) => /primeros auxilios|medicina|biofibras|curativ/i.test(property)) || /parche|botiqu|medic|sellador|field_patch/i.test(`${item.name} ${item.subtype}`));
}

export default function BestiaryPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const [view, setView] = useState<'buscar' | 'glosario'>('buscar');
  const activeIds = new Set(state.creatures.map((creature) => creature.id));
  const allCreatures = [...state.creatures, ...(state.chunkStates ?? []).flatMap((chunk) => chunk.creatures).filter((creature) => !activeIds.has(creature.id))];
  const known = allCreatures.filter((creature) => creature.discovered || state.knownCreatureIds.includes(creature.id) || creature.locationId === state.currentLocationId);
  const living = known.filter((creature) => creature.health > 0);
  const deadCount = known.filter((creature) => creature.health <= 0).length;
  const bondedCount = allCreatures.filter((creature) => creature.bond?.ownerId === state.player.id).length;
  const capacity = getBondedCreatureCapacity(state.player.attributes);
  return <div className="content-panel bestiary-panel">
    <div className="section-intro"><div><div className="eyebrow">BIOREGISTRO // ESPECÍMENES</div><h2>{view === 'buscar' ? 'Buscar bestias' : 'Glosario de fauna'}</h2><p>{view === 'buscar' ? `Fauna viva · ${bondedCount}/${capacity} vínculos · Nexo ${state.player.attributes.nexo} · ${state.player.beastPowers.length}/${MAX_BEAST_POWERS} poderes` : `Conocimiento archivado · ${known.length} registros · ${deadCount} abatidas · linajes, habilidades y anatomía`}</p></div>
      <div className="bestiary-toolbar"><div className="map-scope-switch bestiary-switch" role="tablist" aria-label="Secciones del bestiario"><button type="button" role="tab" id="bestiary-search-tab" aria-controls="bestiary-search-panel" aria-selected={view === 'buscar'} className={view === 'buscar' ? 'active' : ''} onClick={() => setView('buscar')}>Buscar bestias</button><button type="button" role="tab" id="bestiary-glossary-tab" aria-controls="bestiary-glossary-panel" aria-selected={view === 'glosario'} className={view === 'glosario' ? 'active' : ''} onClick={() => setView('glosario')}>Glosario</button></div><Badge tone="amber">{view === 'buscar' ? `${living.length} activas` : `${known.length} registros`}</Badge></div>
    </div>
    <SearchWindow state={state} act={act} creatures={living} bondedCount={bondedCount} capacity={capacity} hidden={view !== 'buscar'} />
    <GlossaryWindow creatures={known} playerId={state.player.id} hidden={view !== 'glosario'} />
  </div>;
}

function SearchWindow({ state, act, creatures, bondedCount, capacity, hidden }: { state: GameState; act: (action: GameAction) => void; creatures: GameState['creatures']; bondedCount: number; capacity: number; hidden: boolean }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [medicineId, setMedicineId] = useState('');
  const medicines = state.player.inventory.filter(isMedical);
  const medicine = medicines.find((item) => item.id === medicineId) ?? medicines[0];
  const types = [...new Set(creatures.map((creature) => creature.category))].sort((a, b) => a.localeCompare(b));
  const normalizedQuery = query.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const visible = creatures.filter((creature) => {
    const textMatch = !normalizedQuery || searchText(creature).includes(normalizedQuery);
    const categoryMatch = category === 'all' || (category === 'sector' && creature.locationId === state.currentLocationId) || (category === 'bonded' && creature.bond?.ownerId === state.player.id) || (category === 'wounded' && creature.health < creature.maxHealth) || (category.startsWith('type:') && creature.category === category.slice(5));
    return textMatch && categoryMatch;
  });
  const categories = [{ id: 'all', label: 'Todas' }, { id: 'sector', label: 'En este sector' }, { id: 'bonded', label: 'Vinculadas' }, { id: 'wounded', label: 'Heridas' }, ...types.map((type) => ({ id: `type:${type}`, label: type }))];
  return <section className="bestiary-window" role="tabpanel" id="bestiary-search-panel" aria-labelledby="bestiary-search-tab" hidden={hidden}>
    <div className="bestiary-tools"><div className="inventory-toolbar"><input className="inventory-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar especie, linaje, habilidad o entorno…" aria-label="Buscar bestias" /><ActionButton icon={Clock3} disabled={Boolean(state.expedition)} onClick={() => act({ type: 'wait' })}>Descansar y curar vinculadas</ActionButton>{medicines.length > 0 && <select className="inventory-select" value={medicine?.id ?? ''} onChange={(event) => setMedicineId(event.target.value)} aria-label="Medicina para las bestias">{medicines.map((item) => <option key={item.id} value={item.id}>{item.name} ×{item.quantity} · cura {item.stats.heal ?? 5}</option>)}</select>}</div>
      <div className="inventory-filters" role="group" aria-label="Categorías de búsqueda de bestias">{categories.map((entry) => <button key={entry.id} type="button" className={`inventory-filter ${category === entry.id ? 'active' : ''}`} aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)}>{entry.label}</button>)}</div><div className="bestiary-result-count">{visible.length} de {creatures.length} bestias coinciden</div>
    </div>
    <div className="creature-list scroll-region" role="region" aria-label="Bestias vivas y registros activos" tabIndex={0}>{visible.map((creature) => {
      const affinity = getCreatureAffinityAttribute(creature);
      const absorbed = Math.min(3, state.player.beastPowers.filter((power) => power.attribute === affinity).reduce((sum, power) => sum + power.bonus, 0));
      const support = Math.min(getCreatureBondSupportBonus(creature), Math.max(0, 3 - absorbed));
      const mine = creature.bond?.ownerId === state.player.id;
      const canTreat = mine && creature.health < creature.maxHealth && Boolean(medicine) && creature.locationId === state.currentLocationId && !state.expedition;
      const bondReason = state.expedition ? 'Los vínculos de fauna se gestionan fuera de una Cicatriz.' : creature.locationId !== state.currentLocationId ? 'La criatura debe estar en el sector actual.' : bondedCount >= capacity ? `Límite de ${capacity} vínculos; aumenta Nexo o libera uno.` : '';
      return <article className="creature-card" key={creature.id}><div className={`creature-glyph ${creature.environment}`}><BioGlyph /></div><div className="creature-main">
        <div className="item-title"><h3>{creature.name}</h3><Badge tone={creature.threat > 7 ? 'danger' : creature.threat > 4 ? 'amber' : 'teal'}>PODER {creature.threat}/10</Badge></div><p>{creature.species} · {creature.variant} · {creature.size} · {creature.category}</p>
        {(creature.subvariant || creature.tertiaryVariant) && <div className="creature-phenotype">{[creature.subvariant, creature.tertiaryVariant].filter(Boolean).join(' · ')}</div>}
        <div className="creature-details"><span><MapPin size={12} /> {creature.biomeName ?? creature.environment}</span><span><Activity size={12} /> población {creature.population}</span><span><Eye size={12} /> inteligencia {creature.intelligence}/10</span><span>rareza {creature.rarity.replace('_', ' ')}</span><span>{creature.lineage} · {creature.lineageTier}{creature.lineageEvolvable ? ` · evolución ${creature.lineageXp}/3` : ' · estable'}</span>{creature.bond && <Badge tone={creature.bond.kind === 'domada' ? 'teal' : 'danger'}>{creature.bond.kind} · lealtad {creature.bond.loyalty}/100</Badge>}</div>
        <div className="creature-vitality"><div className="creature-vitality-label"><span>INTEGRIDAD</span><b>{creature.health}/{creature.maxHealth}</b></div><div className="creature-vitality-track" role="progressbar" aria-label={`Integridad de ${creature.name}`} aria-valuemin={0} aria-valuemax={creature.maxHealth} aria-valuenow={creature.health}><span className={creature.health / creature.maxHealth <= .25 ? 'critical' : creature.health / creature.maxHealth <= .65 ? 'wounded' : ''} style={{ transform: `scaleX(${percent(creature.health, creature.maxHealth) / 100})` }} /><i className="tame-mark" /><i className="enslave-mark" /></div><div className="creature-thresholds"><span>Domar ≤65%</span><span>Esclavizar ≤25%</span></div></div>
        <div className={`creature-support ${mine && support ? 'active' : ''}`}><Zap size={13} />{mine ? <span>Apoyo {affinity} <b>+{support}</b> en tiradas compatibles</span> : creature.bond ? <span>Vínculo de otro personaje.</span> : <span>Afinidad de apoyo: {affinity} · domada +1 con lealtad ≥40; esclavizada +2 desde 20.</span>}</div>
        <div className="creature-behavior">{creature.behavior} {creature.ecology}</div><div className="creature-tags">{creature.traits.slice(0, 4).map((tag) => <Badge key={`trait-${tag}`}>Rasgo: {tag}</Badge>)}{creature.abilities.slice(0, 3).map((tag) => <Badge key={`ability-${tag}`}>{tag}</Badge>)}{creature.weaknesses.slice(0, 2).map((tag) => <Badge key={`weak-${tag}`} tone="teal">Débil: {tag}</Badge>)}</div>
        <div className="creature-actions">{mine ? <>
          {creature.health < creature.maxHealth && <ActionButton icon={Heart} title={medicine ? `Administrar ${medicine.name}.` : 'Necesitas medicina en el inventario.'} onClick={() => medicine && act({ type: 'useItem', itemId: medicine.id, targetId: creature.id })} disabled={!canTreat}>Curar bestia{medicine ? ` · ${medicine.name}` : ''}</ActionButton>}
          <ActionButton icon={Eye} onClick={() => act({ type: 'petTrack', creatureId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId}>Rastrear fauna</ActionButton><ActionButton icon={Hexagon} onClick={() => act({ type: 'petForage', creatureId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId}>Buscar recursos</ActionButton>
          <ActionButton onClick={() => act({ type: 'extractCreaturePower', targetId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || creature.powerExtracted || state.player.beastPowers.length >= MAX_BEAST_POWERS}>{creature.powerExtracted ? 'Capacidad extraída' : 'Absorber capacidad'}</ActionButton>
          {creature.lineageEvolvable && creature.lineageTier !== 'superior' && <ActionButton onClick={() => act({ type: 'trainBloodline', targetId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || state.player.credits < 25}>Entrenar linaje · 25 CR</ActionButton>}
          <ActionButton onClick={() => act({ type: 'releaseCreature', targetId: creature.id })}>Liberar</ActionButton>
        </> : creature.bond ? <Badge tone="amber">VÍNCULO AJENO</Badge> : <>
          <ActionButton title={bondReason} onClick={() => act({ type: 'bondCreature', targetId: creature.id, method: 'domar' })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || creature.health / creature.maxHealth > .65 || bondedCount >= capacity}>Domar</ActionButton>
          <ActionButton title={bondReason} onClick={() => act({ type: 'bondCreature', targetId: creature.id, method: 'esclavizar' })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || creature.health / creature.maxHealth > .25 || bondedCount >= capacity}>Esclavizar</ActionButton>
        </>}</div>
      </div><div className="creature-target-actions"><button className="target-button" aria-label={`Atacar ${creature.name}`} onClick={() => act({ type: 'attack', targetId: creature.id, style: 'auto' })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || mine}><Crosshair size={16} /><span>{creature.locationId === state.currentLocationId ? `ATACAR · ${creature.health}/${creature.maxHealth}` : 'FUERA DE SECTOR'}</span></button><button className="melee-target-button" aria-label={`Atacar ${creature.name} cuerpo a cuerpo`} onClick={() => act({ type: 'attack', targetId: creature.id, style: 'melee' })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || mine}><Zap size={14} /><span>CUERPO A CUERPO</span></button></div>
      </article>;
    })}{visible.length === 0 && <div className="empty-state"><Eye size={25} /><b>{creatures.length ? 'Sin coincidencias' : 'Sin bestias vivas registradas'}</b><span>{creatures.length ? 'Prueba otro término o categoría.' : 'Las bestias abatidas quedan en el glosario. Explora el territorio para encontrar fauna viva.'}</span></div>}</div>
  </section>;
}

function GlossaryWindow({ creatures, playerId, hidden }: { creatures: GameState['creatures']; playerId: string; hidden: boolean }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const types = [...new Set(creatures.map((creature) => creature.category))].sort((a, b) => a.localeCompare(b));
  const normalizedQuery = query.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const visible = creatures.filter((creature) => {
    const textMatch = !normalizedQuery || searchText(creature).includes(normalizedQuery);
    const categoryMatch = category === 'all' || (category === 'alive' && creature.health > 0) || (category === 'dead' && creature.health <= 0) || (category === 'bonded' && creature.bond?.ownerId === playerId) || (category.startsWith('type:') && creature.category === category.slice(5));
    return textMatch && categoryMatch;
  });
  const categories = [{ id: 'all', label: 'Todas' }, { id: 'alive', label: 'Vivas' }, { id: 'dead', label: 'Abatidas' }, { id: 'bonded', label: 'Vinculadas' }, ...types.map((type) => ({ id: `type:${type}`, label: type }))];
  return <section className="bestiary-window glossary-window" role="tabpanel" id="bestiary-glossary-panel" aria-labelledby="bestiary-glossary-tab" hidden={hidden}>
    <div className="bestiary-tools"><div className="inventory-toolbar"><input className="inventory-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en registros, linajes, rasgos o habilidades…" aria-label="Buscar en glosario de bestias" /></div><div className="inventory-filters" role="group" aria-label="Categorías del glosario">{categories.map((entry) => <button key={entry.id} type="button" className={`inventory-filter ${category === entry.id ? 'active' : ''}`} aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)}>{entry.label}</button>)}</div><div className="bestiary-result-count">{visible.length} de {creatures.length} registros coinciden</div></div>
    <div className="glossary-list scroll-region" role="region" aria-label="Conocimiento archivado de bestias" tabIndex={0}>{visible.map((creature) => <article className="creature-card glossary-card" key={creature.id}><div className={`creature-glyph ${creature.environment}`}><BioGlyph /></div><div className="creature-main">
      <div className="item-title"><h3>{creature.name}</h3><Badge tone={creature.health <= 0 ? 'danger' : 'teal'}>{creature.health <= 0 ? 'ABATIDA' : 'VIVA'}</Badge><Badge tone={creature.threat > 7 ? 'danger' : creature.threat > 4 ? 'amber' : 'teal'}>PODER {creature.threat}/10</Badge></div><p>{creature.species} · {creature.variant} · {creature.size} · {creature.category}</p>
      {(creature.subvariant || creature.tertiaryVariant) && <div className="creature-phenotype">{[creature.subvariant, creature.tertiaryVariant].filter(Boolean).join(' · ')}</div>}
      <div className="creature-details"><span><MapPin size={12} /> {creature.biomeName ?? creature.environment}</span><span><Activity size={12} /> población {creature.population}</span><span><Eye size={12} /> inteligencia {creature.intelligence}/10</span><span>rareza {creature.rarity.replace('_', ' ')}</span><span>{ATTRIBUTE_LABELS[getCreatureAffinityAttribute(creature)]} · linaje {creature.lineage} · {creature.lineageTier}{creature.lineageEvolvable ? ` · evolución ${creature.lineageXp}/3` : ' · estable'}</span>{creature.origin && <span>origen {creature.origin.replace('_', ' ')}</span>}{creature.bond && <Badge tone={creature.bond.kind === 'domada' ? 'teal' : 'danger'}>{creature.bond.kind} · lealtad {creature.bond.loyalty}/100{creature.bond.ownerId === playerId ? ' · propio' : ''}</Badge>}</div>
      <div className="creature-behavior">{creature.behavior} {creature.ecology}</div><div className="creature-tags">{creature.traits.map((tag) => <Badge key={`trait-${tag}`}>Rasgo: {tag}</Badge>)}{creature.abilities.map((tag) => <Badge key={`ability-${tag}`}>{tag}</Badge>)}{creature.weaknesses.map((tag) => <Badge key={`weak-${tag}`} tone="teal">Débil: {tag}</Badge>)}{creature.resources.map((tag) => <Badge key={`resource-${tag}`} tone="amber">Recurso: {tag}</Badge>)}</div>
      {creature.anatomy && <details className="anatomy-disclosure"><summary>ANATOMÍA CONOCIDA · {creature.bodyPlan ?? 'plan corporal no clasificado'} · {creature.anatomy.length} nodos raíz</summary><AnatomyTree nodes={creature.anatomy} /></details>}
    </div></article>)}{visible.length === 0 && <div className="empty-state"><BookOpen size={25} /><b>{creatures.length ? 'Sin coincidencias' : 'Glosario vacío'}</b><span>{creatures.length ? 'Cambia los términos o categorías seleccionados.' : 'Explora, combate o doma criaturas para archivar su información.'}</span></div>}</div>
  </section>;
}
