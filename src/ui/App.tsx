import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Activity, Backpack, Bell, BookOpen, ChevronRight, CircleDollarSign,
  Clock3, Coins, Cpu, Crosshair, Download, Eye, FileText, Heart, Hexagon, Home, Map as MapIcon, MapPin, MessageSquare, PawPrint, Plus, Radio, Recycle, Rocket, ScanLine, Settings, Shield, ShoppingCart,
  Skull, Sparkles, Terminal, Upload, UserRound, Users, Wallet, Wrench, X, Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ActionOutcome, GameState, Item, ItemCategory, Location } from '../engine/types';
import { MAX_BEAST_POWERS } from '../engine/types';
import { getWorldTheme, WORLD_THEMES, worldProfessionLabel, type WorldThemeId } from '../engine/multiverse';
import type { GameAction } from '../engine/actions';
import { getCreatureAffinityAttribute, getCreatureBondSupportBonus } from '../engine/creatureSupport';
import { createCharacter, learnableSkills, professions, SKILL_UNLOCK_COST } from '../engine/character';
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, ATTRIBUTE_SHORT_LABELS, ATTRIBUTE_TRAINING_METHODS, getAttributeTrainingCost, getBondedCreatureCapacity } from '../engine/attributes';
import { findWorldMentalSkillOffer, getMentalSkillXpThreshold, getWorldMentalSkillOffers } from '../engine/mentalSkills';
import { deleteSavedWorld, exportGame, importGame, listSavedWorlds, loadGame, saveGame, type LoadedGame, type LocalWorldSummary } from '../persistence/save';
import { NexoScreen, OperatorGate, worldThemeVars, type NexoCreateParams } from './nexo';
import { narrateOutcome } from '../narrative/narrator';
import { parsePanelNavigation } from './commands';
import { formatRepeatDuration, getRepeatCommandKey, getRepeatCooldownRemaining, parseRepeatCommand, REPEAT_COOLDOWN_REFERENCE_MS, REPEAT_COOLDOWN_REFERENCE_QUANTITY } from '../engine/repeat';
import { createDefaultPresentationState, readPresentationPreferences, restoreLegacyPresentation, writePresentationPreferences, type PanelId, type PresentationState } from './preferences';
import { getMarketPrice, getPlayerMarketRelationship } from '../engine/market';
import { missionIsReady, missionProgress, missionRequired } from '../engine/missions';
import { isScarAccessible } from '../engine/scars';
import { corpsesInSector } from '../engine/fieldObjects';
import { getLocalPlaces, type LocalPlace } from '../engine/localMap';
import { getKnownLocations } from '../world/chunkQueries';
import { CRAFTING_RECIPES, getCraftingAvailability, getCraftingMaterialCount, isRecipeUnlocked, type CraftingRecipe } from '../engine/crafting';
import { filterAndSortInventory, INVENTORY_CATEGORIES, RESOURCE_SUBCATEGORIES, resourceSubcategoryOf, type InventoryCategory, type InventorySort, type ResourceSubcategory } from './inventoryFilters';
import { RESEARCH_DOMAINS, RESEARCH_METHODS, getBlueprintRecipeIds, getFieldResearchSources, getResearchOpportunities, getResearchPreview, isBlueprintCompleted } from '../engine/research';
import { advanceLocalWorldClock, clearLocalWorldClock, resetLocalWorldClock } from '../persistence/localWorldClock';
import { multiplayerConfigured } from '../multiplayer/config';
import type { Session } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CharacterSummary, WorldSummary } from '../multiplayer/api';

const RegionalMapPanel = lazy(() => import('./RegionalMapPanel'));

interface MultiplayerGameSession {
  initialGame: GameState;
  worldId: string;
  characterId: string;
  performAction: (action: GameAction) => Promise<ActionOutcome>;
  heartbeat: () => Promise<{ lastActiveAt: string }>;
  onExitToLobby: () => void;
}

function MultiplayerPortal({ onLocalMode, onBackToNexo }: { onLocalMode: () => void; onBackToNexo: () => void }) {
  type Api = typeof import('../multiplayer/api');
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [worldName, setWorldName] = useState('');
  const [localWorldName, setLocalWorldName] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [profession, setProfession] = useState(professions[0] ?? 'Cazador de Cicatrices');
  const [themeId, setThemeId] = useState<WorldThemeId>('tierra_2184');
  const [joinCode, setJoinCode] = useState('');
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [selectedWorld, setSelectedWorld] = useState<WorldSummary | null>(null);
  const [characters, setCharacters] = useState<CharacterSummary[]>([]);
  const [activeCharacter, setActiveCharacter] = useState<CharacterSummary | null>(null);
  const [remoteGame, setRemoteGame] = useState<GameState | null>(null);
  const [localSave, setLocalSave] = useState<GameState | null>(null);
  const [localSaveChecked, setLocalSaveChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    void import('../multiplayer/client').then(({ getSupabaseClient }) => {
      if (!active) return;
      const supabase = getSupabaseClient();
      supabaseRef.current = supabase;
      subscription = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
        setError('');
      }).data.subscription;
      return supabase.auth.getSession().then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setError(`No se pudo recuperar la sesión: ${sessionError.message}`);
        setSession(data.session);
        setAuthLoading(false);
      });
    }).catch((cause: unknown) => {
      if (!active) return;
      setError(cause instanceof Error ? cause.message : 'No se pudo conectar con Supabase.');
      setAuthLoading(false);
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setApi(null);
      setWorlds([]);
      setSelectedWorld(null);
      setCharacters([]);
      setActiveCharacter(null);
      setRemoteGame(null);
      setLocalSave(null);
      setLocalSaveChecked(false);
      return;
    }
    let active = true;
    void import('../multiplayer/api').then((module) => {
      if (active) setApi(module);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el servicio multijugador.');
    });
    return () => { active = false; };
  }, [session?.user.id]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void loadGame().then((loaded) => {
      if (!active) return;
      setLocalSave(loaded?.state ?? null);
      if (loaded) setLocalWorldName(`${loaded.state.player.name} · mundo local`);
      setLocalSaveChecked(true);
    }).catch((cause: unknown) => {
      if (active) {
        setLocalSaveChecked(true);
        setError(cause instanceof Error ? `No se pudo leer el guardado local: ${cause.message}` : 'No se pudo leer el guardado local.');
      }
    });
    return () => { active = false; };
  }, [session?.user.id]);

  const refreshWorlds = useCallback(async () => {
    if (!api) return;
    const result = await api.listWorlds();
    setWorlds(result);
  }, [api]);

  useEffect(() => {
    if (!session || !api) return;
    let active = true;
    setBusy(true);
    void refreshWorlds().catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus mundos.');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [session?.user.id, api, refreshWorlds]);

  useEffect(() => {
    if (!selectedWorld || !activeCharacter || !remoteGame || !api) return;
    let active = true;
    const unsubscribe = api.subscribeToWorld(selectedWorld.id, activeCharacter.id, () => {
      void api.loadCharacterGame(selectedWorld.id, activeCharacter.id).then(({ state }) => {
        if (active) setRemoteGame(state);
      }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'No se pudo sincronizar el mundo.');
      });
    });
    return () => { active = false; unsubscribe(); };
  }, [selectedWorld?.id, activeCharacter?.id, Boolean(remoteGame), api]);

  const selectWorld = useCallback(async (world: WorldSummary) => {
    if (!api) return;
    setBusy(true);
    setError('');
    setSelectedWorld(world);
    setActiveCharacter(null);
    setRemoteGame(null);
    try {
      setCharacters(await api.listCharacters(world.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los personajes.');
    } finally {
      setBusy(false);
    }
  }, [api]);

  const enterCharacter = useCallback(async (character: CharacterSummary) => {
    if (!api || !selectedWorld) return;
    setBusy(true);
    setError('');
    try {
      const { state } = await api.loadCharacterGame(selectedWorld.id, character.id);
      setActiveCharacter(character);
      setRemoteGame(state);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir el personaje.');
    } finally {
      setBusy(false);
    }
  }, [api, selectedWorld]);

  const performRemoteAction = useCallback(async (action: GameAction) => {
    if (!api || !selectedWorld || !activeCharacter) throw new Error('Selecciona un personaje antes de actuar.');
    const outcome = await api.performRemoteAction(selectedWorld.id, activeCharacter.id, action);
    setRemoteGame(outcome.state);
    return outcome;
  }, [api, selectedWorld, activeCharacter]);

  const heartbeat = useCallback(async () => {
    if (!api || !selectedWorld || !activeCharacter) throw new Error('No se pudo actualizar la presencia del personaje.');
    return api.heartbeat(selectedWorld.id, activeCharacter.id);
  }, [api, selectedWorld, activeCharacter]);

  const exitToLobby = useCallback(() => {
    setActiveCharacter(null);
    setRemoteGame(null);
    if (selectedWorld && api) {
      void api.listCharacters(selectedWorld.id).then(setCharacters).catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la lista de personajes.');
      });
    }
  }, [selectedWorld, api]);

  if (remoteGame && activeCharacter && selectedWorld) {
    return <LocalGameApp key={activeCharacter.id} multiplayer={{
      initialGame: remoteGame,
      worldId: selectedWorld.id,
      characterId: activeCharacter.id,
      performAction: performRemoteAction,
      heartbeat,
      onExitToLobby: exitToLobby,
    }} />;
  }

  const submitAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const supabase = supabaseRef.current;
    if (!supabase) {
      setError('El cliente de autenticación todavía no está disponible.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (authMode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: displayName.trim() } },
        });
        if (authError) throw authError;
        if (!data.session) setNotice('Cuenta creada. Revisa tu correo para confirmar la dirección antes de iniciar sesión.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la autenticación.');
    } finally {
      setBusy(false);
    }
  };

  const submitCreateWorld = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!api) return;
    setBusy(true);
    setError('');
    try {
      const created = await api.createWorld(worldName, characterName, profession, themeId);
      await refreshWorlds();
      setSelectedWorld(created.world);
      setCharacters([created.character]);
      setWorldName('');
      const { state } = await api.loadCharacterGame(created.world.id, created.character.id);
      setActiveCharacter(created.character);
      setRemoteGame(state);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo crear el mundo.');
    } finally {
      setBusy(false);
    }
  };

  const submitImportLocalSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!api || !localSave) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const imported = await api.importLocalSave(localWorldName, localSave);
      await refreshWorlds();
      setSelectedWorld(imported.world);
      setCharacters([imported.character]);
      setLocalSave(null);
      if (imported.character.status === 'alive') {
        const { state } = await api.loadCharacterGame(imported.world.id, imported.character.id);
        setActiveCharacter(imported.character);
        setRemoteGame(state);
      } else {
        setNotice('El guardado se importó con su personaje fallecido archivado. Puedes crear un reemplazo en este mundo.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo importar el guardado local.');
    } finally {
      setBusy(false);
    }
  };

  const submitJoinWorld = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!api) return;
    setBusy(true);
    setError('');
    try {
      const world = await api.joinWorld(joinCode);
      setJoinCode('');
      await refreshWorlds();
      await selectWorld(world);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo unir al mundo.');
    } finally {
      setBusy(false);
    }
  };

  const submitCreateCharacter = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!api || !selectedWorld) return;
    setBusy(true);
    setError('');
    try {
      const character = await api.createCharacter(selectedWorld.id, characterName, profession);
      setCharacters((current) => [...current, character]);
      setCharacterName('');
      await enterCharacter(character);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo crear el personaje.');
    } finally {
      setBusy(false);
    }
  };

  const localButton = <button className="portal-local-button" type="button" onClick={onLocalMode}>Continuar en modo local en este dispositivo</button>;
  if (authLoading) return <div className="boot-screen"><div className="boot-symbol"><img src="/scar-mark.svg" alt="" /></div><span>RECUPERANDO CUENTA</span><div className="boot-line"><i /></div></div>;

  return <div className="creation-screen multiplayer-screen">
    <div className="creation-backdrop"><div className="radar-grid" /><div className="scar-sweep" /></div>
    <header className="creation-header"><div className="brand-lockup"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE CICATRICES</span></div></div><div className="portal-header-actions">{session && <button className="action-button" type="button" disabled={busy} onClick={() => void supabaseRef.current?.auth.signOut()}>Cerrar sesión</button>}<button className="portal-text-button" type="button" onClick={onBackToNexo}>← Volver al Nexo</button></div></header>
    <main className="portal-content">
      {!session
        ? <section className="portal-card" aria-labelledby="portal-title">
          <div className="eyebrow"><span className="scan-light" /> ACCESO A LA RED // CUENTA</div>
          <h1 id="portal-title">{authMode === 'login' ? <>Reanuda<br /><em>tu señal.</em></> : <>Registra<br /><em>tu señal.</em></>}</h1>
          <p>Tu cuenta conserva personajes y mundos compartidos entre dispositivos.</p>
          <form onSubmit={(event) => void submitAuth(event)}>
            {authMode === 'signup' && <label className="field-label">Nombre visible<input autoComplete="nickname" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={48} required /></label>}
            <label className="field-label">Correo electrónico<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label className="field-label">Contraseña<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></label>
            <button className="primary-cta" disabled={busy}>{busy ? 'CONECTANDO…' : authMode === 'login' ? 'INICIAR SESIÓN' : 'CREAR CUENTA'}<ChevronRight size={17} /></button>
          </form>
          <button className="portal-text-button" type="button" onClick={() => { setAuthMode((current) => current === 'login' ? 'signup' : 'login'); setError(''); setNotice(''); }}>
            {authMode === 'login' ? '¿Primera vez? Crear una cuenta' : 'Ya tengo cuenta · Iniciar sesión'}
          </button>
          {error && <p className="portal-message error" role="alert">{error}</p>}
          {notice && <p className="portal-message" role="status">{notice}</p>}
          {localButton}
        </section>
        : <section className="portal-lobby" aria-labelledby="portal-title">
          <div className="eyebrow"><span className="scan-light" /> CUENTA // {session.user.email}</div>
          {!selectedWorld
            ? <><h1 id="portal-title">Tus mundos<br /><em>te esperan.</em></h1>
              <div className="portal-columns">
                <section className="portal-panel">
                  <h2>Mundos disponibles</h2>
                  {worlds.length === 0 && <p className="portal-muted">Aún no perteneces a ningún mundo.</p>}
                  <div className="portal-world-list">{worlds.map((world) => <button key={world.id} className="portal-world-card" type="button" onClick={() => void selectWorld(world)}><span><b>{world.name}</b><small>{getWorldTheme(world.themeId).name} · {world.role === 'owner' ? 'ANFITRIÓN' : 'MIEMBRO'} · CÓDIGO {world.joinCode}</small></span><ChevronRight size={17} /></button>)}</div>
                  <form onSubmit={(event) => void submitJoinWorld(event)}>
                    <label className="field-label">Unirse con código<input autoComplete="off" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} maxLength={8} minLength={8} required /></label>
                    <button className="action-button" disabled={busy || !api}>Conectar con mundo</button>
                  </form>
                </section>
                <section className="portal-panel">
                  <h2>Fundar un mundo</h2>
                  <form onSubmit={(event) => void submitCreateWorld(event)}>
                    <label className="field-label">Temática del mundo<select value={themeId} onChange={(event) => {
                      const next = event.target.value;
                      if (profession === getWorldTheme(themeId).defaultProfession) setProfession(getWorldTheme(next).defaultProfession);
                      setThemeId(next as WorldThemeId);
                    }}>{WORLD_THEMES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} — {entry.signature}</option>)}</select></label>
                    <label className="field-label">Nombre del mundo<input value={worldName} onChange={(event) => setWorldName(event.target.value)} maxLength={64} required /></label>
                    <label className="field-label">Primer personaje<input value={characterName} onChange={(event) => setCharacterName(event.target.value)} maxLength={48} required /></label>
                    <label className="field-label">Profesión<select value={profession} onChange={(event) => setProfession(event.target.value)}>{professions.map((entry) => <option key={entry} value={entry}>{worldProfessionLabel(getWorldTheme(themeId), entry)}</option>)}</select></label>
                    <button className="primary-cta" disabled={busy || !api}>{busy ? 'PREPARANDO…' : 'CREAR MUNDO Y PERSONAJE'}<ChevronRight size={17} /></button>
                  </form>
                </section>
              </div>
              {localSave && <section className="portal-panel portal-import-panel">
                <h2>Importar guardado local</h2>
                <p>Se creará un mundo compartido nuevo con el estado del navegador. La copia local no se borrará ni se modificará.</p>
                <form onSubmit={(event) => void submitImportLocalSave(event)}>
                  <label className="field-label">Nombre del mundo<input value={localWorldName} onChange={(event) => setLocalWorldName(event.target.value)} maxLength={64} required /></label>
                  <button className="action-button primary" type="submit" disabled={busy || !api}>{busy ? 'IMPORTANDO…' : 'IMPORTAR COMO MUNDO'}<ChevronRight size={15} /></button>
                </form>
              </section>}
              {!localSave && localSaveChecked && <p className="portal-muted">No se encontró un guardado local para importar.</p>}</>
            : <><button className="portal-text-button" type="button" onClick={() => { setSelectedWorld(null); setCharacters([]); setError(''); }}>← Volver a mundos</button>
              <h1 id="portal-title">{selectedWorld.name}<br /><em>Personajes</em></h1>
              <p className="portal-share-code">Código para invitar jugadores: <strong>{selectedWorld.joinCode}</strong></p>
              <div className="portal-character-list">{characters.map((character) => <article className={`portal-character-card ${character.status}`} key={character.id}>
                <div><b>{character.name}</b><span>{character.profession} · {character.status === 'alive' ? 'EN CAMPO' : character.status === 'dead' ? 'FALLECIDO' : 'ARCHIVADO'}</span></div>
                {character.status === 'alive' && <button className="action-button primary" type="button" disabled={busy} onClick={() => void enterCharacter(character)}>Entrar <ChevronRight size={15} /></button>}
              </article>)}</div>
              <section className="portal-panel portal-create-character">
                <h2>Crear personaje <small>máximo 3 vivos por mundo</small></h2>
                <form onSubmit={(event) => void submitCreateCharacter(event)}>
                  <label className="field-label">Nombre<input value={characterName} onChange={(event) => setCharacterName(event.target.value)} maxLength={48} required /></label>
                  <label className="field-label">Profesión<select value={profession} onChange={(event) => setProfession(event.target.value)}>{professions.map((entry) => <option key={entry} value={entry}>{worldProfessionLabel(getWorldTheme(selectedWorld.themeId), entry)}</option>)}</select></label>
                  <button className="primary-cta" disabled={busy || !api || characters.filter((character) => character.status === 'alive').length >= 3}>{busy ? 'PREPARANDO…' : 'CREAR PERSONAJE'}<ChevronRight size={17} /></button>
                </form>
              </section></>}
          {busy && <p className="portal-message" role="status">Sincronizando con el mundo…</p>}
          {error && <p className="portal-message error" role="alert">{error}</p>}
          {notice && <p className="portal-message" role="status">{notice}</p>}
          {localButton}
        </section>}
    </main>
    <footer className="creation-footer"><span>UNA HORA DE MUNDO · CINCO MINUTOS REALES</span><span>SUPABASE // ESTADO COMPARTIDO</span></footer>
  </div>;
}

type NexusView = 'gate' | 'nexo' | 'network' | 'game';
const OPERATOR_KEY = 'cazadores-cicatrices:operator-v1';

function readOperator(): string {
  try { return localStorage.getItem(OPERATOR_KEY) ?? ''; } catch { return ''; }
}

export function App() {
  const [operator, setOperator] = useState(readOperator);
  const [view, setView] = useState<NexusView>(() => (readOperator() ? 'nexo' : 'gate'));
  const [activeWorld, setActiveWorld] = useState<LoadedGame | null>(null);
  const [worlds, setWorlds] = useState<LocalWorldSummary[]>([]);
  const [loadingWorlds, setLoadingWorlds] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const creationLockRef = useRef(false);

  const refreshWorlds = useCallback(async () => {
    setLoadingWorlds(true);
    try { setWorlds(await listSavedWorlds()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo leer la biblioteca de mundos.'); }
    finally { setLoadingWorlds(false); }
  }, []);

  useEffect(() => { if (view === 'nexo') void refreshWorlds(); }, [view, refreshWorlds]);

  const enterNexo = (name: string) => {
    const next = name.trim().slice(0, 28);
    if (!next) return;
    try { localStorage.setItem(OPERATOR_KEY, next); } catch { /* local operator is best-effort */ }
    setOperator(next);
    setError('');
    setView('nexo');
  };

  const openWorld = useCallback(async (key: string) => {
    setLoadingWorlds(true);
    setError('');
    try {
      const loaded = await loadGame(key);
      if (!loaded) throw new Error('Ese mundo ya no está disponible en esta consola.');
      resetLocalWorldClock(loaded.state.seed);
      setActiveWorld(loaded);
      setView('game');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir el mundo.');
    } finally {
      setLoadingWorlds(false);
    }
  }, []);

  const createWorld = useCallback(async (params: NexoCreateParams) => {
    if (creationLockRef.current) return;
    creationLockRef.current = true;
    setCreating(true);
    setError('');
    try {
      const player = createCharacter(params.characterName || operator, params.profession, params.seed.trim());
      const { createInitialWorld } = await import('../generation/generators');
      const created = createInitialWorld(params.seed.trim(), player, { themeId: params.themeId, worldName: params.worldName });
      resetLocalWorldClock(created.seed);
      await saveGame(created);
      setActiveWorld({ state: created });
      setView('game');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo crear el mundo.');
    } finally {
      creationLockRef.current = false;
      setCreating(false);
    }
  }, [operator]);

  const importWorld = useCallback(async (file: File) => {
    setError('');
    try {
      const loaded = await importGame(file);
      resetLocalWorldClock(loaded.state.seed);
      setActiveWorld(loaded);
      setView('game');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo importar el respaldo.');
    }
  }, []);

  const exportWorld = useCallback(async (key: string) => {
    try {
      const loaded = await loadGame(key);
      if (!loaded) throw new Error('No se encontró ese mundo.');
      exportGame(loaded.state);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo exportar el mundo.');
    }
  }, []);

  const deleteWorld = useCallback(async (key: string) => {
    const target = worlds.find((world) => world.key === key);
    if (!window.confirm(`¿Eliminar el mundo "${target?.name ?? key}" de esta consola? Exporta un respaldo si quieres conservarlo.`)) return;
    try {
      await deleteSavedWorld(key);
      clearLocalWorldClock(key);
      await refreshWorlds();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar el mundo.');
    }
  }, [worlds, refreshWorlds]);

  if (view === 'game' && activeWorld) {
    return <LocalGameApp
      key={activeWorld.state.seed}
      initialGame={activeWorld.state}
      initialLegacyPresentation={activeWorld.legacyPresentation}
      onExitToNexo={() => { setActiveWorld(null); setView('nexo'); void refreshWorlds(); }}
    />;
  }
  if (view === 'network' && multiplayerConfigured) {
    return <MultiplayerPortal onLocalMode={() => setView('nexo')} onBackToNexo={() => setView('nexo')} />;
  }
  if (view === 'gate' || !operator) {
    return <OperatorGate error={error} onSubmit={enterNexo} />;
  }
  return <NexoScreen
    operator={operator}
    worlds={worlds}
    loadingWorlds={loadingWorlds}
    error={error}
    creating={creating}
    onChangeOperator={() => { setError(''); setView('gate'); }}
    onCreate={(params) => void createWorld(params)}
    onOpen={(key) => void openWorld(key)}
    onDelete={(key) => void deleteWorld(key)}
    onExport={(key) => void exportWorld(key)}
    onImport={(file) => void importWorld(file)}
    onMultiplayer={() => { setError(''); setView(multiplayerConfigured ? 'network' : 'nexo'); }}
    multiplayerConfigured={multiplayerConfigured}
  />;
}

const panels: Array<{ id: PanelId; label: string; icon: LucideIcon }> = [
  { id: 'mundo', label: 'Registro', icon: FileText },
  { id: 'inventario', label: 'Carga', icon: Backpack },
  { id: 'fabricacion', label: 'Fabricación', icon: Wrench },
  { id: 'investigacion', label: 'Investigación', icon: BookOpen },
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
  fabricacion: 'Fabricación y construcción', investigacion: 'Investigación aplicada',
  bestiario: 'Índice de fauna', facciones: 'Redes y jurisdicciones', mercado: 'Intercambio local',
  misiones: 'Contratos abiertos', cicatrices: 'Lecturas dimensionales', progresion: 'Ficha operativa',
};

function formatMoney(value: number): string {
  return Math.round(value).toLocaleString('es-419');
}

function percent(value: number, max: number): number {
  return Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
}

function StatBar({ label, value, max, tone = '' }: { label: string; value: number; max: number; tone?: string }) {
  return <div className="stat-bar-wrap">
    <div className="stat-bar-label"><span>{label}</span><b>{Math.round(value)}<i> / {max}</i></b></div>
    <div className={`stat-bar ${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}><span style={{ transform: `scaleX(${percent(value, max) / 100})` }} /></div>
  </div>;
}

function Badge({ children, tone = '' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function ActionButton({ children, onClick, icon: Icon, tone = '', disabled = false, title }: {
  children: React.ReactNode; onClick: () => void; icon?: LucideIcon; tone?: string; disabled?: boolean; title?: string;
}) {
  return <button type="button" className={`action-button ${tone}`} onClick={onClick} disabled={disabled} title={title}>
    {Icon && <Icon size={15} strokeWidth={1.8} />}<span>{children}</span>
  </button>;
}

function PlayerRail({ state, selectedPanel, onPanel }: { state: GameState; selectedPanel: PanelId; onPanel: (panel: PanelId) => void }) {
  const player = state.player;
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const weapon = player.inventory.find((entry) => entry.id === player.equipped.arma);
  const armor = player.inventory.find((entry) => entry.id === player.equipped.torso);
  const theme = getWorldTheme(state.themeId);
  return <aside className="left-rail scroll-region">
    <section className="player-card panel-card">
      <div className="section-overline">OPERADOR <span className="status-live">EN LÍNEA</span></div>
      <div className="player-heading"><div className="avatar-frame"><UserRound size={24} /><span className="avatar-notch" /></div><div><h2>{player.name}</h2><p>{worldProfessionLabel(theme, player.profession)} <span>· NIV {player.level}</span></p></div></div>
      <div className="location-pill" title={location?.name}><MapPin size={13} /><span>{location?.name ?? 'Sector no registrado'}</span></div>
      {location?.biomeName && <div className="location-biome">BIOMA · {location.biomeName}</div>}
      <StatBar label="INTEGRIDAD" value={player.health} max={player.maxHealth} tone="health" />
      <StatBar label="RESISTENCIA" value={player.stamina} max={player.maxStamina} tone="stamina" />
      <StatBar label={theme.terms.radiation.toUpperCase()} value={player.radiation} max={100} tone="radiation" />
      <div className="quick-stats">
        <div><Wallet size={14} /><b>{formatMoney(player.credits)}</b><small>{theme.terms.credits.toUpperCase()}</small></div>
        <div><Cpu size={14} /><b>{player.cyberwareLoad}<small> / {player.cyberwareLimit}</small></b><small>{theme.terms.chrome}</small></div>
      </div>
      <div className="attribute-row">
        {ATTRIBUTE_KEYS.map((key) => <div key={key} title={`${ATTRIBUTE_LABELS[key]}: ${player.attributes[key]}`}><span>{ATTRIBUTE_SHORT_LABELS[key]}</span><b>{player.attributes[key]}</b></div>)}
      </div>
      <div className="bond-capacity-note" title="La capacidad de vínculos crece con la estadística mental Nexo.">VÍNCULOS · {getBondedCreatureCapacity(player.attributes)}</div>
      <div className="equipped-strip"><span>EN USO</span><b>{weapon?.name ?? 'Sin arma'} <i>·</i> {armor?.name ?? 'Sin protección'}</b></div>
      {player.injuries.length > 0 && <div className="injury-tags">{player.injuries.map((injury) => <Badge key={injury} tone="danger">{injury}</Badge>)}</div>}
    </section>
    <nav className="main-nav" aria-label="Sistemas del juego">
      <div className="nav-label">SISTEMAS</div>
      {panels.map(({ id, label, icon: Icon }, index) => <button key={id} className={`nav-item ${selectedPanel === id ? 'active' : ''}`} aria-current={selectedPanel === id ? 'page' : undefined} style={{ '--rise-delay': `${index * 35}ms` } as CSSProperties} onClick={() => onPanel(id)}>
        <Icon size={16} strokeWidth={1.8} /><span>{label}</span>{selectedPanel === id && <ChevronRight size={13} className="nav-caret" />}
      </button>)}
    </nav>
    <div className="rail-foot"><span className="rail-seed">SEED · {state.seed.slice(0, 12)}</span><span>{theme.era}</span></div>
  </aside>;
}

function WorldPanel({ state }: { state: GameState }) {
  const entries = state.journal;
  const newestEntryId = entries[entries.length - 1]?.id;
  const journalRef = useRef<HTMLDivElement>(null);
  const followsLatestRef = useRef(true);
  const [followingLatest, setFollowingLatest] = useState(true);

  useEffect(() => {
    const journal = journalRef.current;
    if (journal && followsLatestRef.current) journal.scrollTop = journal.scrollHeight;
  }, [newestEntryId]);

  useEffect(() => {
    const keepLatestInView = () => {
      const journal = journalRef.current;
      if (journal && followsLatestRef.current) journal.scrollTop = journal.scrollHeight;
    };
    window.addEventListener('resize', keepLatestInView);
    return () => window.removeEventListener('resize', keepLatestInView);
  }, []);

  const updateFollowState = () => {
    const journal = journalRef.current;
    if (!journal) return;
    const followsLatest = journal.scrollHeight - journal.scrollTop - journal.clientHeight < 24;
    followsLatestRef.current = followsLatest;
    setFollowingLatest(followsLatest);
  };

  const showLatest = () => {
    const journal = journalRef.current;
    if (!journal) return;
    followsLatestRef.current = true;
    setFollowingLatest(true);
    journal.scrollTop = journal.scrollHeight;
  };

  return <div className="world-panel">
    <div className="section-intro">
      <div><div className="eyebrow">BITÁCORA // DÍA {state.day} · {String(state.hour).padStart(2, '0')}:00</div><h2>Lo que ha cambiado</h2><p>El registro conserva consecuencias, no instrucciones.</p></div>
      <Badge tone="teal"><span className="live-dot" /> {entries.length} eventos</Badge>
    </div>
    <div className="journal-window">
      <div className="journal-list scroll-region" ref={journalRef} onScroll={updateFollowState} role="log" aria-label="Bitácora de eventos, del más antiguo al más reciente" aria-live="polite" aria-relevant="additions" aria-atomic="false" tabIndex={0}>
        {entries.map((entry, index) => <article className={`journal-entry kind-${entry.kind} ${index === entries.length - 1 ? 'newest' : ''}`} key={`${entry.id}-${entry.tick}-${index}`}>
          <div className="journal-marker" aria-hidden="true"><span /></div>
          <div className="journal-body"><div className="journal-meta"><span>{entry.timeLabel}</span><b>{entry.tags?.[0] ?? entry.kind}</b></div><p>{entry.text}</p></div>
        </article>)}
        {entries.length === 0 && <div className="empty-state"><FileText size={24} /><b>Bitácora vacía</b><span>El próximo acontecimiento quedará registrado aquí.</span></div>}
      </div>
      {!followingLatest && <button className="journal-latest" onClick={showLatest}><ChevronRight size={14} /> Ir al evento más reciente</button>}
    </div>
  </div>;
}

function InventoryPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const player = state.player;
  const items = player.inventory;
  const equipped = new Set(Object.values(player.equipped));
  const slots: Record<string, string | undefined> = player.equipped;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('all');
  const [resourceSubcategory, setResourceSubcategory] = useState<ResourceSubcategory>('all');
  const [sort, setSort] = useState<InventorySort>('recent');
  const [equippedOnly, setEquippedOnly] = useState(false);
  const visibleItems = filterAndSortInventory(items, { query, category, resourceSubcategory, equippedOnly, equippedIds: equipped, sort });
  const localCorpses = corpsesInSector(state, state.currentLocationId);
  const sellable = items.some((item) => !equipped.has(item.id) && (item.category === 'material' || item.category === 'carcasa'));
  const dismantlable = items.some((item) => !equipped.has(item.id) && item.category !== 'material');
  const repairable = items.some((item) => item.condition < 100);
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">INVENTARIO // MASA ESTIMADA {items.reduce((sum, item) => sum + item.weight * item.quantity, 0).toFixed(1)} KG</div><h2>Carga recuperada</h2><p>{items.reduce((sum, item) => sum + item.quantity, 0)} unidades · {player.credits} créditos disponibles</p></div><Badge tone="amber">{visibleItems.length} / {items.length} referencias</Badge></div>
    <div className="batch-actions" role="group" aria-label="Acciones en lote">
      {localCorpses.length > 0 && <button type="button" className="batch-highlight" disabled={Boolean(state.expedition)} onClick={() => act({ type: 'collectCorpses' })}><Skull size={14} /> Recoger {localCorpses.length} cuerpo(s) del sector</button>}
      <button type="button" disabled={!sellable || Boolean(state.expedition)} onClick={() => act({ type: 'sellBatch', scope: 'material' })}><Coins size={14} /> Vender recursos</button>
      <button type="button" disabled={!dismantlable} onClick={() => act({ type: 'dismantleBatch', scope: 'unequipped' })}><X size={14} /> Desmantelar lote</button>
      <button type="button" disabled={!repairable} onClick={() => act({ type: 'repairBatch' })}><Wrench size={14} /> Reparar lote</button>
    </div>
    <div className="equipment-slots"><div className="slot-title">PLATAFORMA ACTIVA</div>{(['arma', 'torso', 'cabeza', 'implante', 'herramienta'] as const).map((slot) => {
      const id = slots[slot];
      const item = [...items, ...player.installedCyberware].find((entry) => entry.id === id);
      return <div className="equipment-slot" key={slot}><span>{slot}</span><b>{item?.name ?? 'Sin asignar'}</b><small title={item?.contextBiomeName}>{item ? `${item.condition}% · ${item.rarity.replace('_', ' ')} · ${item.contextBiomeName ?? item.material}` : 'Ranura libre'}</small></div>;
    })}</div>
    <div className="inventory-toolbar">
      <input className="inventory-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, material o propiedad…" aria-label="Buscar en el inventario" />
      <select className="inventory-select" value={sort} onChange={(event) => setSort(event.target.value as InventorySort)} aria-label="Ordenar inventario">
        <option value="recent">Más recientes</option>
        <option value="name">Nombre</option>
        <option value="value">Valor</option>
        <option value="condition">Condición</option>
        <option value="quantity">Cantidad</option>
      </select>
      <label className="inventory-check"><input type="checkbox" checked={equippedOnly} onChange={(event) => setEquippedOnly(event.target.checked)} /> Equipados</label>
    </div>
    <div className="inventory-filters" role="group" aria-label="Categorías del inventario">
      {INVENTORY_CATEGORIES.map((entry) => <button key={entry.id} type="button" className={`inventory-filter ${category === entry.id ? 'active' : ''}`} aria-pressed={category === entry.id} onClick={() => { setCategory(entry.id); setResourceSubcategory('all'); }}>{entry.label}</button>)}
    </div>
    {category === 'material' && <div className="inventory-subfilters" role="group" aria-label="Subcategorías de recursos">
      <span className="subfilter-label">RECURSO</span>
      <button type="button" className={`inventory-filter sub ${resourceSubcategory === 'all' ? 'active' : ''}`} aria-pressed={resourceSubcategory === 'all'} onClick={() => setResourceSubcategory('all')}>Todos</button>
      {RESOURCE_SUBCATEGORIES.map((entry) => <button key={entry.id} type="button" className={`inventory-filter sub ${resourceSubcategory === entry.id ? 'active' : ''}`} aria-pressed={resourceSubcategory === entry.id} onClick={() => setResourceSubcategory(entry.id)}>{entry.label}</button>)}
    </div>}
    <div className="item-list scroll-region" role="region" aria-label="Objetos del inventario" tabIndex={0}>
      {visibleItems.map((item) => <ItemCard key={item.id} item={item} isEquipped={equipped.has(item.id)} onEquip={() => act({ type: 'equip', itemId: item.id })} onRepair={() => act({ type: 'repair', itemId: item.id })} onModify={() => act({ type: 'modify', itemId: item.id })} onDismantle={() => act({ type: 'dismantle', itemId: item.id })} onUse={() => act({ type: 'useItem', itemId: item.id })} onInstall={() => act({ type: 'installCyberware', itemId: item.id })} />)}
      {visibleItems.length === 0 && <div className="empty-state"><Backpack size={25} /><b>{items.length ? 'Ningún objeto coincide con los filtros' : 'La carga está vacía'}</b><span>{items.length ? 'Ajusta la búsqueda o las categorías activas.' : 'Recupera materiales, comercia o completa una expedición.'}</span></div>}
    </div>
  </div>;
}

const CRAFT_FILTERS: ReadonlyArray<{ id: 'all' | 'estructura' | ItemCategory; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'arma', label: 'Armamento' },
  { id: 'armadura', label: 'Protección' },
  { id: 'herramienta', label: 'Herramientas' },
  { id: 'ciberware', label: 'Implantes' },
  { id: 'consumible', label: 'Consumibles' },
  { id: 'material', label: 'Materiales' },
  { id: 'estructura', label: 'Estructuras' },
];

function CraftingPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const [filter, setFilter] = useState<'all' | 'estructura' | ItemCategory>('all');
  const filtered = CRAFTING_RECIPES.filter((recipe) => filter === 'all' || (filter === 'estructura' ? recipe.output.kind === 'building' : recipe.output.kind === 'item' && recipe.output.category === filter));
  const groups = new Map<string, CraftingRecipe[]>();
  for (const recipe of filtered) {
    const group = recipe.output.kind === 'building' ? 'Estructuras' : recipe.output.category.toUpperCase();
    groups.set(group, [...(groups.get(group) ?? []), recipe]);
  }
  return <div className="content-panel">
    <div className="section-intro"><div><h2>Fabricación y construcción</h2><p>Convierte recursos en equipo, suministros y estructuras. Los planos avanzados se habilitan mediante Investigación.</p></div><Badge tone="teal">{filtered.length} / {CRAFTING_RECIPES.length} planos</Badge></div>
    <div className="inventory-filters" role="group" aria-label="Categorías de fabricación">
      {CRAFT_FILTERS.map((entry) => <button key={entry.id} type="button" className={`inventory-filter ${filter === entry.id ? 'active' : ''}`} aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>{entry.label}</button>)}
    </div>
    <div className="craft-recipe-list scroll-region" role="region" aria-label="Planos de fabricación" tabIndex={0}>
      {[...groups.entries()].map(([group, recipes]) => <section className="craft-group" key={group}>
        <div className="craft-group-title">{group}<span>{recipes.length} planos</span></div>
        {recipes.map((recipe) => {
          const unlocked = isRecipeUnlocked(recipe, state.unlockedRecipeIds);
          const availability = getCraftingAvailability(recipe, state.player.inventory);
          const blueprint = recipe.researchId ? getBlueprintRecipeIds(`research-${recipe.id}`).length > 0 : false;
          const buildingType = recipe.output.kind === 'building' ? recipe.output.type : undefined;
          const buildingExists = Boolean(buildingType && location?.buildings.some((building) => building.type === buildingType));
          const cannotBuildHere = recipe.output.kind === 'building' && (Boolean(state.expedition) || !location || buildingExists);
          const blockedReason = !unlocked
            ? blueprint ? `Investiga y completa el proyecto para desbloquear «${recipe.name}».` : 'Este plano no está disponible en el catálogo de investigación.'
            : buildingExists
              ? 'Este sector ya tiene una estructura de ese tipo.'
              : state.expedition && recipe.output.kind === 'building'
                ? `No puedes desplegar estructuras permanentes dentro de una ${getWorldTheme(state.themeId).terms.scar}.`
                : !location && recipe.output.kind === 'building'
                  ? 'No se encuentra el sector donde construir.'
                  : !availability.available
                    ? `Faltan ${availability.missing.map((entry) => `${entry.amount - getCraftingMaterialCount(state.player.inventory, entry.key)} ${entry.key}`).join(', ')}.`
                    : undefined;
          const outputName = recipe.output.name;
          return <article className={`craft-recipe-row ${!unlocked ? 'locked' : ''}`} key={recipe.id}>
            <div className="craft-recipe-copy">
              <div className="item-title"><h3>{recipe.name}</h3><Badge tone={recipe.output.kind === 'building' ? 'amber' : unlocked ? 'teal' : ''}>{recipe.output.kind === 'building' ? 'ESTRUCTURA' : unlocked ? recipe.output.category : 'BLOQUEADO'}</Badge></div>
              <p>{recipe.description}</p>
              <div className="craft-recipe-meta">
                <span><b>Produce</b> {outputName}{recipe.output.kind === 'item' && (recipe.output.quantity ?? 1) > 1 ? ` ×${recipe.output.quantity}` : ''}</span>
                <span><b>Materiales</b> {recipe.materials.map((material) => `${material.key} ${getCraftingMaterialCount(state.player.inventory, material.key)}/${material.amount}`).join(' · ')}</span>
              </div>
              {blockedReason && <small className="craft-block-reason" role="status">{blockedReason}</small>}
            </div>
            <ActionButton icon={recipe.output.kind === 'building' ? Plus : Wrench} tone={unlocked && availability.available && !cannotBuildHere ? 'primary' : ''} disabled={!unlocked || !availability.available || cannotBuildHere} title={blockedReason} onClick={() => act({ type: 'craft', recipeId: recipe.id })}>{recipe.output.kind === 'building' ? 'Construir' : 'Fabricar'}</ActionButton>
          </article>;
        })}
      </section>)}
      {filtered.length === 0 && <div className="empty-state"><Wrench size={24} /><b>Sin planos en esta categoría</b><span>Selecciona otra categoría o investiga nuevos planos.</span></div>}
    </div>
  </div>;
}

function ResearchPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const activeProjects = state.researchProjects.filter((project) => project.status === 'active');
  const completedProjects = state.researchProjects.filter((project) => project.status === 'completed').slice(-5).reverse();
  const activeBlueprintIds = new Set(activeProjects.map((project) => project.blueprintId));
  const opportunities = getResearchOpportunities(state, 'procedural');
  const fieldSources = getFieldResearchSources(state).filter((source) => Boolean(source.blueprint));
  const reverseTargets = state.player.inventory
    .map((item) => ({ item, preview: getResearchPreview(state, 'reverse_engineering', item.id) }))
    .filter((entry) => Boolean(entry.preview));
  const factionTargets = state.factions
    .map((faction) => ({ faction, preview: getResearchPreview(state, 'information_theft', faction.id) }))
    .filter((entry) => Boolean(entry.preview));
  const completedCount = state.researchProjects.filter((project) => project.status === 'completed').length;
  const remainingRecipes = CRAFTING_RECIPES.filter((recipe) => recipe.researchId !== undefined && !state.unlockedRecipeIds.includes(recipe.id)).length;
  return <div className="content-panel">
    <div className="section-intro"><div><h2>Investigación aplicada</h2><p>Inicia un proyecto y deja que avance solo con las horas del mundo, incluso sin conexión. Cada plano se genera según la semilla, el entorno, la fuente y la facción; al concluir desbloquea su receta de fabricación.</p></div><Badge tone="amber">{activeProjects.length} activos · {remainingRecipes} planos pendientes</Badge></div>
    <section className="research-method-section">
      <div className="research-method-heading"><h3>Proyectos activos</h3><p>El reloj del mundo suma una hora de estudio por cada hora de juego. Los estudios de campo, la ingeniería inversa y el robo de información se pausan durante las expediciones.</p></div>
      {activeProjects.length > 0 ? <div className="research-project-list">{activeProjects.map((project) => {
        const elapsed = Math.min(project.elapsedHours, project.requiredHours);
        const remaining = Math.max(0, project.requiredHours - elapsed);
        const method = RESEARCH_METHODS.find((entry) => entry.id === project.method)?.name ?? 'Investigación';
        const recipeNames = getBlueprintRecipeIds(project.blueprintId).map((recipeId) => CRAFTING_RECIPES.find((recipe) => recipe.id === recipeId)?.name).filter(Boolean);
        return <article className="research-project-row" key={project.id}>
          <div className="research-project-copy">
            <div className="item-title"><h3>{project.title}</h3><Badge tone="amber">{method}</Badge>{project.compromised && <Badge tone="pink">EXPUESTO</Badge>}</div>
            <p>{project.description}</p>
            <div className="research-project-status"><span>HORAS DE MUNDO</span><b>{elapsed}/{project.requiredHours} h</b><span>· faltan {remaining} h</span>{project.compromised && <span>· extracción expuesta</span>}</div>
            <div className="research-progress"><div className="research-progress-track" role="progressbar" aria-label={`Progreso de ${project.title}`} aria-valuemin={0} aria-valuemax={project.requiredHours} aria-valuenow={elapsed}><span style={{ transform: `scaleX(${percent(elapsed, project.requiredHours) / 100})` }} /></div></div>
            {recipeNames.length > 0 && <small className="research-project-reward">Desbloquea: {recipeNames.join(', ')}</small>}
          </div>
          <Badge tone="teal">EN CURSO</Badge>
        </article>;
      })}</div> : <p className="quiet-empty">No hay proyectos activos. Elige una disciplina o una fuente compatible para iniciar uno.</p>}
    </section>
    <section className="research-method-section">
      <div className="research-method-heading"><h3>{RESEARCH_METHODS[0]?.name}</h3><p>{RESEARCH_METHODS[0]?.description}</p></div>
      {opportunities.length > 0 ? <div className="research-source-list scroll-region">{opportunities.map((blueprint) => {
        const active = activeBlueprintIds.has(blueprint.id);
        const completed = isBlueprintCompleted(blueprint.id, state.unlockedRecipeIds);
        const domainName = RESEARCH_DOMAINS.find((entry) => entry.id === blueprint.domain)?.name ?? blueprint.domain;
        return <div className="research-source-row" key={blueprint.id}><div><b>{blueprint.title}</b><span>{domainName} · dificultad {blueprint.difficulty} · {blueprint.requiredHours} h estimadas · {blueprint.description}</span></div><ActionButton icon={ScanLine} disabled={completed || active} title={completed ? 'Ya conoces este plano.' : active ? 'El proyecto ya está en curso.' : 'Iniciar proyecto de tiempo'} onClick={() => act({ type: 'research', method: 'procedural', domain: blueprint.domain, blueprintId: blueprint.id })}>{completed ? 'Completado' : active ? 'En curso' : 'Analizar'}</ActionButton></div>;
      })}</div> : <p className="quiet-empty">Todos los planos procedurales están desbloqueados o en curso. Las fuentes de abajo aún pueden generar planos específicos.</p>}
    </section>
    <section className="research-method-section">
      <div className="research-method-heading"><h3>Fuentes del entorno</h3><p>Estudia criaturas, lugares y objetos del sector actual (edificios, vehículos y puntos del plano local) para orientar un análisis procedural hacia sus planos. La fuente no se consume y el estudio se pausa durante las expediciones.</p></div>
      {fieldSources.length > 0 ? <div className="research-source-list scroll-region">{fieldSources.map((source) => {
        const blueprint = source.blueprint!;
        const active = activeBlueprintIds.has(blueprint.id);
        const completed = isBlueprintCompleted(blueprint.id, state.unlockedRecipeIds);
        const domainName = RESEARCH_DOMAINS.find((entry) => entry.id === source.domain)?.name ?? source.domain;
        const kindLabel = source.kind === 'creature' ? 'CRIATURA' : source.kind === 'object' ? 'OBJETO' : 'LUGAR';
        return <div className="research-source-row" key={source.targetId}><div><b>{blueprint.title}</b><span>{kindLabel} · {source.name} · {source.detail} · {domainName} · dificultad {blueprint.difficulty} · {blueprint.requiredHours} h estimadas · {blueprint.description}</span></div><ActionButton icon={Eye} disabled={Boolean(state.expedition) || completed || active} title={state.expedition ? 'No puedes estudiar el sector desde dentro de una Cicatriz.' : completed ? 'Ya conoces este plano.' : active ? 'El proyecto ya está en curso.' : `Iniciar estudio de campo sobre ${source.name}`} onClick={() => act({ type: 'research', method: 'procedural', domain: source.domain, targetId: source.targetId, blueprintId: blueprint.id })}>{completed ? 'Completado' : active ? 'En curso' : 'Estudiar'}</ActionButton></div>;
      })}</div> : <p className="quiet-empty">No hay fuentes del entorno con planos pendientes en este sector. Los puntos de investigación del mapa local también inician estudios de campo.</p>}
    </section>
    <section className="research-method-section">
      <div className="research-method-heading"><h3>{RESEARCH_METHODS[1]?.name}</h3><p>{RESEARCH_METHODS[1]?.description}</p></div>
      {reverseTargets.length > 0 ? <div className="research-source-list scroll-region">{reverseTargets.map(({ item, preview }) => preview ? <div className="research-source-row" key={item.id}><div><b>{preview.title}</b><span>{item.name} · {item.category} · {item.rarity.replace('_', ' ')} · dificultad {preview.difficulty} · {preview.requiredHours} h estimadas</span></div><ActionButton icon={Eye} disabled={Boolean(state.expedition)} title={state.expedition ? 'La ingeniería inversa requiere un banco de estudio exterior.' : 'Consume una unidad y estudia su plano'} onClick={() => act({ type: 'research', method: 'reverse_engineering', targetId: item.id, blueprintId: preview.id })}>Estudiar</ActionButton></div> : null)}</div> : <p className="quiet-empty">No tienes objetos compatibles para estudiar o ya completaste sus planos.</p>}
    </section>
    <section className="research-method-section">
      <div className="research-method-heading"><h3>{RESEARCH_METHODS[2]?.name}</h3><p>{RESEARCH_METHODS[2]?.description}</p></div>
      {factionTargets.length > 0 ? <div className="research-source-list scroll-region">{factionTargets.map(({ faction, preview }) => preview ? <div className="research-source-row" key={faction.id}><div><b>{preview.title}</b><span>{faction.name} · {faction.kind} · dificultad {preview.difficulty} · {preview.requiredHours} h estimadas · la preparación fallida puede exponer la extracción</span></div><ActionButton icon={Eye} disabled={Boolean(state.expedition)} title={state.expedition ? 'La extracción de archivos requiere una red exterior.' : 'Iniciar filtración encubierta'} onClick={() => act({ type: 'research', method: 'information_theft', targetId: faction.id, blueprintId: preview.id })}>Extraer</ActionButton></div> : null)}</div> : <p className="quiet-empty">No quedan archivos de facción relevantes por investigar.</p>}
    </section>
    {completedProjects.length > 0 && <section className="research-method-section completed-research">
      <div className="research-method-heading"><h3>Investigaciones concluidas</h3><p>{completedCount} proyectos completados. Los planos desbloqueados se fabrican desde el panel de Fabricación.</p></div>
      <div className="research-source-list scroll-region">{completedProjects.map((project) => {
        const recipeNames = getBlueprintRecipeIds(project.blueprintId).map((recipeId) => CRAFTING_RECIPES.find((recipe) => recipe.id === recipeId)?.name).filter(Boolean);
        return <div className="research-source-row" key={project.id}><div><b>{project.title}</b><span>{recipeNames.join(' · ')} · {project.requiredHours} h de mundo</span></div><Badge tone="teal">COMPLETADO</Badge></div>;
      })}</div>
    </section>}
  </div>;
}

function ItemCard({ item, isEquipped, onEquip, onRepair, onModify, onDismantle, onUse, onInstall }: {
  item: Item; isEquipped: boolean; onEquip: () => void; onRepair: () => void; onModify: () => void; onDismantle: () => void; onUse: () => void; onInstall: () => void;
}) {
  const rarityClass = item.rarity.replace('_', '-');
  const fabricated = item.properties.includes('fabricado');
  return <article className={`item-card rarity-${rarityClass}`}>
    <div className="item-icon"><PackageIcon category={item.category} /></div>
    <div className="item-info"><div className="item-title"><h3>{item.name}</h3><Badge tone={rarityClass}>{item.rarity.replace('_', ' ')}</Badge>{fabricated && <span className="item-material-tag">fabricado</span>}{item.category === 'material' && <span className="item-material-tag">{RESOURCE_SUBCATEGORIES.find((entry) => entry.id === resourceSubcategoryOf(item))?.label ?? 'recurso'}</span>}{item.category === 'carcasa' && <span className="item-material-tag">cuerpo · desmantelar</span>}</div><p>{item.description}</p><div className="item-attrs"><span>{item.category === 'material' ? 'recursos' : item.category}</span><span>{item.subtype.replace(/_/g, ' ')}</span><span>{item.quality}</span><span>{item.material}</span>{item.contextBiomeName && <span>bioma · {item.contextBiomeName}</span>}{item.properties.slice(0, 3).map((property) => <span key={property}>{property}</span>)}<span>{formatMoney(item.value)} cr</span>{item.quantity > 1 && <span>×{item.quantity}</span>}</div><div className="condition-line"><span>CONDICIÓN</span><div><i style={{ width: `${item.condition}%` }} /></div><b>{item.condition}%</b></div></div>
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
  const Icon = category === 'arma' ? Crosshair : category === 'ciberware' ? Cpu : category === 'material' ? Hexagon : category === 'armadura' ? Shield : category === 'consumible' ? Heart : category === 'carcasa' ? Skull : Backpack;
  return <Icon size={19} strokeWidth={1.7} />;
}

function localActionIcon(action: LocalPlace['actions'][number]): LucideIcon {
  if (action.id === 'setHomeBase') return Home;
  switch (action.actionType) {
    case 'use': return Zap;
    case 'repair': return Wrench;
    case 'appropriate': return Home;
    case 'investigate': return Eye;
    case 'recycle': return Recycle;
    case 'travel': return ChevronRight;
    case 'collect': return Backpack;
    case 'forage': return Hexagon;
    case 'scan': return ScanLine;
    case 'hunt': return Crosshair;
    default: return MapPin;
  }
}

function LocalPlaceMarker({ place, onAction }: { place: LocalPlace; onAction: (actionId: string, targetId: string) => void }) {
  const primaryAction = place.actions[0];
  const PrimaryIcon = primaryAction ? localActionIcon(primaryAction) : null;
  return <div className={`local-place kind-${place.kind}`} style={{ left: `${place.x}%`, top: `${place.y}%` }} title={`${place.name} · ${place.status} · ${place.description}`}>
    <span className="place-point" /><span className="place-label">{place.name}</span>
    {primaryAction && PrimaryIcon && <button type="button" className="place-action-btn" aria-label={`${primaryAction.label} · ${place.name}`} onClick={() => onAction(primaryAction.id, primaryAction.targetId ?? place.sourceId ?? place.id)} title={primaryAction.disabledReason || primaryAction.label} disabled={Boolean(primaryAction.disabled)}><PrimaryIcon size={12} strokeWidth={2} /></button>}
    {place.actions.length > 1 && <span className="place-action-count" title={place.actions.slice(1).map((action) => action.label).join(' · ')}>+{place.actions.length - 1}</span>}
  </div>;
}

function BaseMenu({ state, act, onClose }: { state: GameState; act: (action: GameAction) => void; onClose: () => void }) {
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

function MapPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const current = state.locations.find((entry) => entry.id === state.currentLocationId);
  const [scope, setScope] = useState<'local' | 'regional'>('local');
  const [baseOpen, setBaseOpen] = useState(false);
  const localPlaces = getLocalPlaces(state);
  const localCorpses = corpsesInSector(state, state.currentLocationId);
  const localContacts = state.npcs.filter((npc) => npc.alive && npc.locationId === state.currentLocationId).length;
  const localCreatures = state.creatures.filter((creature) => creature.locationId === state.currentLocationId && creature.health > 0).length;
  const handlePlaceAction = (actionId: string, targetId?: string) => {
    if (actionId === 'setHomeBase') act({ type: 'setHomeBase', locationId: targetId ?? '' });
    else if (actionId === 'claimOutpost') act({ type: 'claimOutpost', locationId: targetId ?? '' });
    else if (actionId === 'travel') {
      const targetLocation = state.locations.find((entry) => entry.id === targetId);
      if (targetLocation) act({ type: 'travel', locationId: targetLocation.id });
    }
    else if (actionId === 'use') act({ type: 'useVehicle', targetId: targetId ?? '' });
    else if (actionId === 'repair') act({ type: 'repairVehicle', targetId: targetId ?? '' });
    else if (actionId === 'appropriate') act({ type: 'appropriateVehicle', targetId: targetId ?? '' });
    else if (actionId === 'investigate') act({ type: 'investigatePlace', targetId: targetId ?? '' });
    else if (actionId === 'recycle') act({ type: 'recyclePlace', targetId: targetId ?? '' });
    else if (actionId === 'collect') act({ type: 'collectCorpses' });
    else if (actionId === 'forage') act({ type: 'forage' });
    else if (actionId === 'hunt') act({ type: 'searchFauna' });
    else if (actionId === 'scan') act({ type: 'scan' });
  };
  if (scope === 'regional') {
    return <Suspense fallback={<div className="content-panel"><p>Cargando mapa de rutas...</p></div>}><RegionalMapPanel state={state} act={act} setScope={setScope} /></Suspense>;
  }
  if (baseOpen) return <BaseMenu state={state} act={act} onClose={() => setBaseOpen(false)} />;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">PLANO LOCAL // CIUDAD ACTUAL</div><h2>{current?.name ?? 'Ciudad sin cartografiar'}</h2><p>{`${current?.region} · ${localPlaces.length} lugares locales · ${current?.buildings.length ?? 0} instalaciones · ${localContacts} contactos · ${localCreatures} criaturas presentes en el sector.`}</p></div><div className="map-controls"><div className="map-scope-switch" role="group" aria-label="Alcance del mapa"><button type="button" className="active" aria-pressed={true} onClick={() => setScope('local')}>Ciudad</button><button type="button" aria-pressed={false} onClick={() => setScope('regional')}>Rutas</button></div><Badge tone="teal">{state.locations.filter((entry) => entry.discovered).length} / {state.locations.length} sectores</Badge><ActionButton icon={Plus} tone="primary" onClick={() => act({ type: 'scout' })}>Explorar frontera</ActionButton><ActionButton icon={state.homeBaseId ? Home : UserRound} tone="primary" disabled={Boolean(state.expedition)} onClick={() => setBaseOpen(true)}>Base</ActionButton></div></div>
    <div className="local-context" aria-label="Entorno del sector actual">
      <Badge tone="teal">{current?.environment ?? 'entorno desconocido'}</Badge>
      {current?.biomeName && <Badge>{current.biomeName}</Badge>}
      <Badge tone={(current?.danger ?? 0) >= 7 ? 'danger' : 'amber'}>RIESGO {current?.danger ?? 0}/10</Badge>
      <Badge>{current?.population ?? 0} habitantes</Badge>
      {current?.factionControl && <Badge>{current.factionControl}</Badge>}
      {current?.chunkId && <Badge>CHUNK [{current.chunkX ?? 0}, {current.chunkY ?? 0}]</Badge>}
      {current?.resources.slice(0, 4).map((resource) => <Badge key={`local-resource-${resource}`}>{resource}</Badge>)}
    </div>
    <div className="sector-map local-map">
      <div className="map-grid" />
      <div className="map-scanline" />
      <svg className="map-connections" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{localPlaces.map((place) => <line key={`local-link-${place.id}`} x1={50} y1={50} x2={place.x} y2={place.y} />)}</svg>
      {localPlaces.map((place) => <LocalPlaceMarker key={place.id} place={place} onAction={handlePlaceAction} />)}
      <div className="map-axis axis-x">LOCAL // {current?.name ?? state.seed.slice(0, 4)}</div><div className="map-axis axis-y">{current?.region ?? ''} · {String(state.day).padStart(2, '0')}</div>
    </div>
    <div className="location-list scroll-region" role="region" aria-label="Lugares de la ciudad actual" tabIndex={0}>{localPlaces.map((place) => <div className={`location-row ${place.kind === 'nucleo' ? 'current' : ''}`} key={place.id}><div className="location-symbol">{place.kind === 'restos' ? <Skull size={15} /> : place.kind === 'nicho' ? <PawPrint size={15} /> : place.kind === 'nave' ? <Rocket size={15} /> : place.kind === 'taller' ? <Wrench size={15} /> : place.kind === 'laboratorio' ? <Cpu size={15} /> : place.kind === 'reciclaje' ? <Recycle size={15} /> : place.kind === 'vivienda' ? <Home size={15} /> : place.kind === 'puesto' ? <MapPin size={15} /> : <MapPin size={15} />}</div><div className="location-data"><b>{place.name}</b><span>{place.description}{place.services.length ? ` · ${place.services.join(', ')}` : ''}</span></div><div className="location-status">{place.status}</div><div className="place-actions">{place.actions.map((action) => <button key={action.id} type="button" className="place-list-action" onClick={() => handlePlaceAction(action.id, action.targetId ?? place.sourceId ?? place.id)} disabled={action.disabled} title={action.disabledReason || action.label}>{action.label}</button>)}</div></div>)}</div>
    {localCorpses.length > 0 && <div className="local-corpses"><span><Skull size={14} /> {localCorpses.length} cuerpo(s) de bestia sin recoger en {current?.name}</span><ActionButton icon={Backpack} tone="primary" disabled={Boolean(state.expedition)} onClick={() => act({ type: 'collectCorpses' })}>Recoger cuerpos</ActionButton></div>}
    {Boolean(current?.buildings?.length) && <section className="structure-section"><div className="subhead"><div><div className="eyebrow">PLANO DEL SECTOR</div><h3>Instalaciones registradas</h3></div><Badge>{current?.buildings.length} estructuras</Badge></div><div className="structure-list">{current?.buildings.map((building) => <article className="structure-card" key={building.id}><div><b>{building.name}</b><span>{building.type} · {building.era.replace('precolapso', 'precolapso').replace('reconstruccion', 'reconstrucción')}</span><p>{building.description}</p><small>{building.services.join(' · ')}{building.factionControl ? ` · control: ${building.factionControl}` : ''}</small></div><strong>{building.condition}%</strong></article>)}</div></section>}
  </div>;
}

function BestiaryPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const [view, setView] = useState<'buscar' | 'glosario'>('buscar');
  const activeCreatureIds = new Set(state.creatures.map((creature) => creature.id));
  const allCreatures = [
    ...state.creatures,
    ...(state.chunkStates ?? []).flatMap((chunk) => chunk.creatures).filter((creature) => !activeCreatureIds.has(creature.id)),
  ];
  const knownCreatures = allCreatures.filter((creature) => creature.discovered || state.knownCreatureIds.includes(creature.id) || creature.locationId === state.currentLocationId);
  const livingCreatures = knownCreatures.filter((creature) => creature.health > 0);
  const deadCreatures = knownCreatures.filter((creature) => creature.health <= 0);
  const bondedCount = allCreatures.filter((creature) => creature.bond?.ownerId === state.player.id).length;
  const bondCapacity = getBondedCreatureCapacity(state.player.attributes);
  return <div className="content-panel bestiary-panel">
    <div className="section-intro">
      <div>
        <div className="eyebrow">BIOREGISTRO // ESPECÍMENES</div>
        <h2>{view === 'buscar' ? 'Buscar bestias' : 'Glosario de fauna'}</h2>
        <p>{view === 'buscar'
          ? `Fauna viva en el sector y registros activos · ${bondedCount}/${bondCapacity} criaturas vinculadas (Nexo ${state.player.attributes.nexo}) · ${state.player.beastPowers.length}/${MAX_BEAST_POWERS} poderes`
          : `Archivo de conocimiento · ${knownCreatures.length} bestias conocidas (${deadCreatures.length} abatidas) · linajes, habilidades, debilidades y anatomía`}</p>
      </div>
      <div className="bestiary-toolbar">
        <div className="map-scope-switch bestiary-switch" role="tablist" aria-label="Secciones del bestiario">
          <button type="button" role="tab" aria-selected={view === 'buscar'} className={view === 'buscar' ? 'active' : ''} onClick={() => setView('buscar')}>Buscar bestias</button>
          <button type="button" role="tab" aria-selected={view === 'glosario'} className={view === 'glosario' ? 'active' : ''} onClick={() => setView('glosario')}>Glosario</button>
        </div>
        <Badge tone="amber">{view === 'buscar' ? `${livingCreatures.length} activas` : `${knownCreatures.length} registros`}</Badge>
      </div>
    </div>
    {view === 'buscar'
      ? <BestiarySearchWindow state={state} act={act} creatures={livingCreatures} bondedCount={bondedCount} bondCapacity={bondCapacity} />
      : <BestiaryGlossaryWindow creatures={knownCreatures} playerId={state.player.id} />}
  </div>;
}

function BestiarySearchWindow({ state, act, creatures, bondedCount, bondCapacity }: {
  state: GameState;
  act: (action: GameAction) => void;
  creatures: GameState['creatures'];
  bondedCount: number;
  bondCapacity: number;
}) {
  return <section className="bestiary-window" role="tabpanel" aria-label="Buscar bestias">
    <div className="creature-list scroll-region" role="region" aria-label="Bestias vivas y registros activos" tabIndex={0}>{creatures.map((creature) => {
      const affinityAttribute = getCreatureAffinityAttribute(creature);
      const availableSupport = getCreatureBondSupportBonus(creature);
      const absorbedBonus = Math.min(3, state.player.beastPowers.filter((power) => power.attribute === affinityAttribute).reduce((sum, power) => sum + power.bonus, 0));
      const supportBonus = Math.min(availableSupport, Math.max(0, 3 - absorbedBonus));
      const supportsPlayer = creature.bond?.ownerId === state.player.id
        && creature.locationId === state.currentLocationId
        && creature.health > 0
        && !state.expedition;
      const bondBlockReason = state.expedition
        ? 'Los vínculos de fauna se gestionan fuera de una Cicatriz.'
        : creature.locationId !== state.currentLocationId
          ? 'La criatura debe estar en el sector actual.'
          : creature.health <= 0
            ? 'La criatura está neutralizada.'
            : bondedCount >= bondCapacity
              ? `Límite de ${bondCapacity} vínculos alcanzado; mejora Nexo o libera uno para intentar otro.`
              : '';
      return <article className="creature-card" key={creature.id}>
      <div className={`creature-glyph ${creature.environment}`}><BioGlyph /></div>
      <div className="creature-main">
        <div className="item-title"><h3>{creature.name}</h3><Badge tone={creature.threat > 7 ? 'danger' : creature.threat > 4 ? 'amber' : 'teal'}>PODER {creature.threat}/10</Badge></div>
        <p>{creature.species} · {creature.variant} · {creature.size} · {creature.category}</p>
        {(creature.subvariant || creature.tertiaryVariant) && <div className="creature-phenotype">{[creature.subvariant, creature.tertiaryVariant].filter(Boolean).join(' · ')}</div>}
        <div className="creature-details">
          <span><MapPin size={12} /> {creature.biomeName ?? creature.environment}</span><span><Activity size={12} /> población {creature.population}</span><span><Eye size={12} /> inteligencia {creature.intelligence}/10</span>
          <span>rareza {creature.rarity.replace('_', ' ')}</span><span>{creature.lineageTier}{creature.lineageEvolvable ? ` · evolución ${creature.lineageXp}/3` : ' · estable'}</span>
          {creature.origin && <span>{creature.origin.replace('_', ' ')}</span>}<span>{creature.lineage}</span>
          {creature.bond && <Badge tone={creature.bond.kind === 'domada' ? 'teal' : 'danger'}>{creature.bond.kind} · lealtad {creature.bond.loyalty}/100</Badge>}
        </div>
        <div className="creature-vitality">
          <div className="creature-vitality-label"><span>INTEGRIDAD</span><b>{creature.health}/{creature.maxHealth}</b></div>
          <div className="creature-vitality-track" role="progressbar" aria-label={`Integridad de ${creature.name}`} aria-valuemin={0} aria-valuemax={creature.maxHealth} aria-valuenow={creature.health} aria-valuetext={`${creature.health} de ${creature.maxHealth}; domar requiere 65% o menos y esclavizar 25% o menos`}>
            <span className={creature.health / creature.maxHealth <= 0.25 ? 'critical' : creature.health / creature.maxHealth <= 0.65 ? 'wounded' : ''} style={{ transform: `scaleX(${percent(creature.health, creature.maxHealth) / 100})` }} />
            <i className="tame-mark" aria-hidden="true" /><i className="enslave-mark" aria-hidden="true" />
          </div>
          <div className="creature-thresholds"><span>Domar ≤65%</span><span>Esclavizar ≤25%</span></div>
        </div>
        <div className={`creature-support ${supportsPlayer && supportBonus ? 'active' : ''}`}>
          <Zap size={13} aria-hidden="true" />
          {creature.bond?.ownerId === state.player.id
            ? supportsPlayer
              ? supportBonus
                ? <span>Apoyo {affinityAttribute} <b>+{supportBonus}</b> · tiradas compatibles; tope combinado +3{creature.bond.kind === 'esclavizada' ? ' · −1 lealtad/hora; escapa al llegar a 0' : ' · lealtad estable'}</span>
                : <span>Su afinidad es {affinityAttribute}, pero los ecos absorbidos ya alcanzan el tope combinado +3.</span>
              : <span>{state.expedition ? 'El apoyo de fauna no alcanza el interior de una Cicatriz.' : 'El apoyo se activa cuando la criatura está viva en este sector.'}</span>
            : creature.bond
              ? <span>Vínculo de otro personaje; su apoyo no está disponible para ti.</span>
              : <span>Afinidad de apoyo: {affinityAttribute} · domada +1 con lealtad ≥40; esclavizada +2 desde 20, +1 desde 10.</span>}
        </div>
        <div className="creature-behavior">{creature.behavior} {creature.ecology}</div>
        <div className="creature-tags">{creature.traits.slice(0, 4).map((trait) => <Badge key={`trait-${trait}`}>Rasgo: {trait}</Badge>)}{creature.abilities.slice(0, 3).map((ability) => <Badge key={`ability-${ability}`}>{ability}</Badge>)}{creature.weaknesses.slice(0, 2).map((weakness) => <Badge key={`weakness-${weakness}`} tone="teal">Débil: {weakness}</Badge>)}</div>
        <div className="creature-actions">
          {creature.bond?.ownerId === state.player.id ? <>
            <ActionButton title={creature.powerExtracted ? 'Esta criatura ya entregó una capacidad.' : state.player.beastPowers.length >= MAX_BEAST_POWERS ? 'Límite de poderes heredados alcanzado.' : 'Extrae una capacidad permanente; reduce la lealtad.'} onClick={() => act({ type: 'extractCreaturePower', targetId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || creature.powerExtracted || state.player.beastPowers.length >= MAX_BEAST_POWERS}>Absorber capacidad{creature.powerExtracted ? ' · extraída' : ''}</ActionButton>
            {creature.lineageEvolvable && creature.lineageTier !== 'superior' && <ActionButton title={`Aporta un punto de experiencia compartida al linaje ${creature.lineage}.`} onClick={() => act({ type: 'trainBloodline', targetId: creature.id })} disabled={Boolean(state.expedition) || creature.locationId !== state.currentLocationId || state.player.credits < 25}>Entrenar linaje · 25 CR</ActionButton>}
            <ActionButton title={creature.bond.kind === 'esclavizada' ? 'Rompe el control y libera a la criatura.' : 'Permite que la criatura regrese a su territorio.'} onClick={() => act({ type: 'releaseCreature', targetId: creature.id })}>Liberar</ActionButton>
          </> : creature.bond ? <Badge tone="amber">VÍNCULO AJENO</Badge> : <>
            <ActionButton title={`${bondBlockReason ? `${bondBlockReason} ` : ''}Domar requiere ≤65% de integridad; actual ${Math.round(percent(creature.health, creature.maxHealth))}%. Prueba de sintonía y supervivencia.`} onClick={() => act({ type: 'bondCreature', targetId: creature.id, method: 'domar' })} disabled={Boolean(state.expedition) || creature.health <= 0 || creature.locationId !== state.currentLocationId || creature.health / creature.maxHealth > 0.65 || bondedCount >= bondCapacity}>Domar</ActionButton>
            <ActionButton title={`${bondBlockReason ? `${bondBlockReason} ` : ''}Esclavizar requiere ≤25% de integridad; actual ${Math.round(percent(creature.health, creature.maxHealth))}%. Prueba de fuerza; el vínculo se deteriora cada hora.`} onClick={() => act({ type: 'bondCreature', targetId: creature.id, method: 'esclavizar' })} disabled={Boolean(state.expedition) || creature.health <= 0 || creature.locationId !== state.currentLocationId || creature.health / creature.maxHealth > 0.25 || bondedCount >= bondCapacity}>Esclavizar</ActionButton>
          </>}
        </div>
        {!creature.bond && bondedCount >= bondCapacity && <p className="creature-action-note" role="note">Límite activo ({bondCapacity}): mejora tu Nexo o libera una criatura vinculada antes de intentar otro vínculo.</p>}
        {creature.anatomy && <details className="anatomy-disclosure"><summary>ANATOMÍA · {creature.bodyPlan ?? 'plan corporal no clasificado'} · {creature.anatomy.length} nodos raíz</summary><AnatomyTree nodes={creature.anatomy} /></details>}
      </div>
      <div className="creature-target-actions">
        <button className="target-button" aria-label={`Atacar ${creature.name} con estilo automático`} title={state.expedition ? 'La fauna exterior no es alcanzable desde una Cicatriz; usa las acciones de caza dimensional' : creature.locationId === state.currentLocationId ? 'Usa fuego disponible y recurre al combate cuerpo a cuerpo si no tienes munición.' : 'La criatura no está en este sector'} onClick={() => act({ type: 'attack', targetId: creature.id, style: 'auto' })} disabled={Boolean(state.expedition) || creature.health <= 0 || creature.bond?.ownerId === state.player.id || creature.locationId !== state.currentLocationId}><Crosshair size={16} /><span>{creature.health <= 0 ? 'NEUTRALIZADA' : creature.bond?.ownerId === state.player.id ? 'VINCULADA' : state.expedition ? 'EN EXPEDICIÓN' : creature.locationId === state.currentLocationId ? `ATACAR · ${creature.health}/${creature.maxHealth}` : 'FUERA DE SECTOR'}</span></button>
        <button className="melee-target-button" aria-label={`Atacar ${creature.name} cuerpo a cuerpo`} title="Elige combate cuerpo a cuerpo; no consume munición." onClick={() => act({ type: 'attack', targetId: creature.id, style: 'melee' })} disabled={Boolean(state.expedition) || creature.health <= 0 || creature.bond?.ownerId === state.player.id || creature.locationId !== state.currentLocationId}><Zap size={14} /><span>CUERPO A CUERPO</span></button>
      </div>
    </article>;})}{creatures.length === 0 && <div className="empty-state"><Eye size={25} /><b>Sin bestias vivas registradas</b><span>Las bestias abatidas quedan archivadas en el glosario. Explora un territorio para encontrar fauna viva.</span></div>}</div>
  </section>;
}

function BestiaryGlossaryWindow({ creatures, playerId }: { creatures: GameState['creatures']; playerId: string }) {
  return <section className="bestiary-window glossary-window" role="tabpanel" aria-label="Glosario de fauna">
    <div className="glossary-list scroll-region" role="region" aria-label="Conocimiento archivado de bestias" tabIndex={0}>{creatures.map((creature) => {
      const dead = creature.health <= 0;
      return <article className="creature-card glossary-card" key={creature.id}>
        <div className={`creature-glyph ${creature.environment}`}><BioGlyph /></div>
        <div className="creature-main">
          <div className="item-title">
            <h3>{creature.name}</h3>
            <Badge tone={dead ? 'danger' : 'teal'}>{dead ? 'ABATIDA' : 'VIVA'}</Badge>
            <Badge tone={creature.threat > 7 ? 'danger' : creature.threat > 4 ? 'amber' : 'teal'}>PODER {creature.threat}/10</Badge>
          </div>
          <p>{creature.species} · {creature.variant} · {creature.size} · {creature.category}</p>
          {(creature.subvariant || creature.tertiaryVariant) && <div className="creature-phenotype">{[creature.subvariant, creature.tertiaryVariant].filter(Boolean).join(' · ')}</div>}
          <div className="creature-details">
            <span><MapPin size={12} /> {creature.biomeName ?? creature.environment}</span>
            <span><Activity size={12} /> población {creature.population}</span>
            <span><Eye size={12} /> inteligencia {creature.intelligence}/10</span>
            <span>rareza {creature.rarity.replace('_', ' ')}</span>
            <span>linaje {creature.lineage} · {creature.lineageTier}{creature.lineageEvolvable ? ` · evolución ${creature.lineageXp}/3` : ' · estable'}</span>
            {creature.origin && <span>origen {creature.origin.replace('_', ' ')}</span>}
            {creature.bond && <Badge tone={creature.bond.kind === 'domada' ? 'teal' : 'danger'}>{creature.bond.kind} · lealtad {creature.bond.loyalty}/100{creature.bond.ownerId === playerId ? ' · propio' : ''}</Badge>}
          </div>
          <div className="creature-behavior">{creature.behavior} {creature.ecology}</div>
          <div className="creature-tags">
            {creature.traits.map((trait) => <Badge key={`trait-${trait}`}>Rasgo: {trait}</Badge>)}
            {creature.abilities.map((ability) => <Badge key={`ability-${ability}`}>{ability}</Badge>)}
            {creature.weaknesses.map((weakness) => <Badge key={`weakness-${weakness}`} tone="teal">Débil: {weakness}</Badge>)}
            {creature.resources.map((resource) => <Badge key={`resource-${resource}`} tone="amber">Recurso: {resource}</Badge>)}
          </div>
          {creature.anatomy && <details className="anatomy-disclosure"><summary>ANATOMÍA CONOCIDA · {creature.bodyPlan ?? 'plan corporal no clasificado'} · {creature.anatomy.length} nodos raíz</summary><AnatomyTree nodes={creature.anatomy} /></details>}
        </div>
      </article>;
    })}{creatures.length === 0 && <div className="empty-state"><BookOpen size={25} /><b>Glosario vacío</b><span>Explora, combate o doma criaturas para archivar su información, linaje y habilidades conocidas.</span></div>}</div>
  </section>;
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
    <div className="faction-list scroll-region" role="region" aria-label="Facciones conocidas" tabIndex={0}>{state.factions.map((faction) => {
      const member = state.player.memberFactionIds.includes(faction.id);
      const rep = state.player.factionStanding[faction.id] ?? 0;
      const location = getKnownLocations(state).find((entry) => faction.territoryIds.includes(entry.id));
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
    {settlement ? <><div className="demographics-strip">{Object.entries(settlement.demographics ?? {}).map(([role, count]) => <span key={role}><b>{count}</b> {role}</span>)}</div><div className="market-relationship">TRATO LOCAL · REP {relationship.standing ?? 0} · {relationship.affiliated ? 'AFILIACIÓN ACTIVA' : 'SIN AFILIACIÓN'} · COMERCIO R{relationship.commerceRank ?? 0}</div><div className="market-table scroll-region" role="region" aria-label="Mercancías disponibles" tabIndex={0}><div className="market-row market-head"><span>BIEN / PROCEDENCIA</span><span>STOCK</span><span>DEMANDA</span><span>PRECIO</span><span /></div>{goods.map((listing) => {
      const price = getMarketPrice(listing, marketLocation, undefined, relationship);
      return <div className="market-row" key={listing.itemKey}><div className="good-cell"><div className="market-good-icon"><ShoppingCart size={15} /></div><div><b>{listing.label}</b><small>{listing.category} · ref {listing.itemKey}</small></div></div><span>{listing.stock}</span><span className={listing.demand > listing.supply ? 'demand-high' : ''}>{listing.demand.toFixed(1)}</span><b className="price-cell">{formatMoney(price)} <small>CR</small></b><button className="buy-button" onClick={() => act({ type: 'buy', itemKey: listing.itemKey })} disabled={listing.stock < 1 || state.player.credits < price}>Adquirir</button></div>;
    })}{goods.length === 0 && <div className="empty-state">El asentamiento no tiene mercancía disponible.</div>}</div>
      <div className="market-sell"><div className="subhead"><div><div className="eyebrow">REVENTA / RECUPERACIÓN</div><h3>Objetos negociables</h3></div><Wallet size={17} /></div>{state.player.inventory.length === 0 ? <p>No hay carga para ofrecer.</p> : <div className="market-sell-list scroll-region" role="region" aria-label="Todos los objetos disponibles para vender" tabIndex={0}>{state.player.inventory.map((item) => <div className="sell-row" key={item.id}><span>{item.name} <small>×{item.quantity}</small></span><b>{formatMoney(Math.floor(getMarketPrice({ itemKey: item.subtype, label: item.name, basePrice: item.value, supply: 2, demand: 1, stock: 4, category: item.category }, marketLocation, undefined, relationship) * 0.72 * item.condition / 100))} CR</b><button onClick={() => act({ type: 'sell', itemId: item.id })}>Vender 1</button></div>)}</div>}</div>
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
      <div className="mission-column scroll-region" role="region" aria-label="Señales abiertas" tabIndex={0}><div className="list-heading">SEÑALES ABIERTAS <span>{available.length}</span></div>{available.map((mission) => <MissionCard mission={mission} key={mission.id} actionLabel="Aceptar" act={() => act({ type: 'acceptMission', missionId: mission.id })} />)}{available.length === 0 && <p className="quiet-empty">No hay ofertas nuevas aquí.</p>}</div>
      <div className="mission-column scroll-region" role="region" aria-label="Misiones activas" tabIndex={0}><div className="list-heading">ACTIVOS <span>{active.length}</span></div>{active.map((mission) => <MissionCard mission={mission} key={mission.id} actionLabel={missionIsReady(mission) ? 'Cobrar' : 'En curso'} disabled={!missionIsReady(mission)} act={() => act({ type: 'completeMission', missionId: mission.id })} />)}{active.length === 0 && <p className="quiet-empty">Ningún compromiso vigente.</p>}</div>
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
    {mission.status === 'activa' && <div className="mission-progress" role="status"><div><span>EVIDENCIA DEL OBJETIVO</span><b>{Math.min(progress, required)} / {required}</b></div><i role="progressbar" aria-label="Progreso del objetivo" aria-valuemin={0} aria-valuemax={required} aria-valuenow={Math.min(progress, required)}><span style={{ transform: `scaleX(${percent(progress, required) / 100})` }} /></i></div>}
    <div className="mission-footer"><span><Wallet size={13} /> {formatMoney(mission.rewardCredits)} CR</span><span>REP +{mission.rewardRep}</span><ActionButton icon={ChevronRight} tone="primary" onClick={act} disabled={disabled}>{actionLabel}</ActionButton></div>
  </article>;
}

function ScarsPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const activeScar = state.scars.find((scar) => scar.id === state.expedition?.scarId);
  const activeScarIds = new Set(state.scars.map((scar) => scar.id));
  const knownLocations = getKnownLocations(state);
  const archivedScars = (state.chunkStates ?? []).flatMap((chunk) => chunk.scars).filter((scar) => !activeScarIds.has(scar.id));
  const scars = [...state.scars, ...archivedScars];
  const allCreatures = [
    ...state.creatures,
    ...(state.chunkStates ?? []).flatMap((chunk) => chunk.creatures),
  ];
  return <div className="content-panel scars-panel">
    <div className="section-intro"><div><div className="eyebrow">LECTURAS UMBRAL // EXTRACCIÓN NO GARANTIZADA</div><h2>Cicatrices conocidas</h2><p>Los umbrales no son permanentes: el tiempo puede disiparlos, pero su lectura queda archivada.</p></div><ActionButton icon={ScanLine} tone="primary" onClick={() => act({ type: 'scan' })}>Rastrear umbral</ActionButton></div>
    {state.expedition && activeScar && <section className="expedition-console"><div className="expedition-head"><div><div className="eyebrow"><span className="live-dot danger-dot" /> EXPEDICIÓN ACTIVA</div><h3>{activeScar.name}</h3><span className="scar-biome">{activeScar.biomeName ?? activeScar.environment} · {activeScar.dimension}</span></div><Badge tone={activeScar.instability >= 70 ? 'danger' : 'amber'}>{activeScar.instability}% INESTABILIDAD</Badge></div><div className="instability-meter"><span role="progressbar" aria-label="Inestabilidad de la Cicatriz" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activeScar.instability} style={{ transform: `scaleX(${percent(activeScar.instability, 100) / 100})` }} /></div><div className="expedition-data"><div><small>VENTANA</small><b>{state.expedition.extractionWindow} acciones</b></div><div><small>HALLAZGOS EN CAMPO</small><b>{state.expedition.collected.length} objetos</b></div><div><small>EVENTOS REGISTRADOS</small><b>{state.expedition.discovered.length}</b></div></div><div className="button-row"><ActionButton icon={Eye} onClick={() => act({ type: 'exploreScar', mode: 'survey' })}>Analizar entorno</ActionButton><ActionButton icon={Backpack} onClick={() => act({ type: 'exploreScar', mode: 'salvage' })}>Recuperar botín</ActionButton><ActionButton icon={Crosshair} onClick={() => act({ type: 'exploreScar', mode: 'hunt' })}>Caza · automático</ActionButton><ActionButton icon={Zap} onClick={() => act({ type: 'exploreScar', mode: 'hunt', combatStyle: 'melee' })}>Caza cuerpo a cuerpo</ActionButton><ActionButton icon={Zap} tone="danger" onClick={() => act({ type: 'extract' })}>Extraer ahora</ActionButton></div></section>}
    <div className="scar-list scroll-region" role="region" aria-label="Cicatrices conocidas" tabIndex={0}>{scars.map((scar) => {
      const origin = knownLocations.find((location) => location.id === scar.originLocationId);
      const scarIsActive = activeScarIds.has(scar.id);
      const species = scar.discovered ? Array.from(new Set(allCreatures.filter((creature) => creature.locationId === scar.id && (creature.discovered || state.knownCreatureIds.includes(creature.id))).map((creature) => creature.species))) : [];
      return <article className={`scar-card ${!isScarAccessible(scar) ? 'collapsed' : ''}`} key={scar.id}>
        <div className="scar-glyph"><span /><i /></div>
        <div className="scar-main">
          <div className="item-title"><h3>{scar.name}</h3><Badge tone={scar.instability >= 70 ? 'danger' : scar.instability >= 40 ? 'amber' : 'teal'}>{scar.state}</Badge></div>
          <p>{scar.discovered ? `${scar.dimension} · ${scar.biomeName ?? scar.environment} · ${scar.anomaly}` : 'Lectura pendiente · geometría y hábitat sin confirmar'}</p>
          <div className="scar-details"><span>Inestabilidad <b>{scar.instability}%</b></span>{scar.discovered ? <><span>Extracción: <b>{scar.extraction}</b></span><span>Ecosistema: {scar.ecosystem}</span><span>Origen: <b>{origin?.discovered ? origin.name : 'sin registro'}</b>{scar.originBiomeName ? ` · ${scar.originBiomeName}` : ''}</span><span>Fauna identificada: <b>{species.length}</b></span></> : <span>Datos del umbral: <b>sin lectura</b></span>}</div>
          <div className="scar-tags">{scar.discovered && <>{scar.resources.slice(0, 3).map((value) => <Badge key={`r-${value}`}>{value}</Badge>)}{scar.technology.slice(0, 2).map((value) => <Badge key={`t-${value}`} tone="amber">{value}</Badge>)}{species.slice(0, 2).map((value) => <Badge key={`c-${value}`}>Fauna: {value}</Badge>)}{scar.hazards.slice(0, 2).map((value) => <Badge key={`h-${value}`} tone="danger">Riesgo: {value}</Badge>)}{scar.apexId && <Badge tone="danger">FIRMA APEX</Badge>}{scar.apexDefeated && <Badge tone="teal">APEX ABATIDA</Badge>}</>}</div>
        </div>
        <div className="scar-actions">{isScarAccessible(scar) && scarIsActive && !state.expedition && <ActionButton icon={ChevronRight} tone="primary" onClick={() => act({ type: 'enterScar', scarId: scar.id })}>Cruzar</ActionButton>}<small>{scar.state === 'disipada' ? 'DISIPADA · ARCHIVO' : scar.collapsed ? 'COLAPSADA · ARCHIVO' : !scarIsActive ? 'ARCHIVADA · VIAJA AL CHUNK' : scar.discovered ? 'LECTURA DISPONIBLE' : 'SIN LECTURA'}</small></div>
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
    { id: 'mente', name: 'Mente', desc: 'Aptitudes procedurales del Nexo y su temática', icon: Sparkles },
  ] as const;
  const implants = state.player.inventory.filter((item) => item.category === 'ciberware');
  const beastPowers = state.player.beastPowers;
  const mentalOffers = getWorldMentalSkillOffers(state.themeId, state.seed);
  const learnedNames = new Set(state.player.skills.map((skill) => skill.name));
  const availableSkills = [
    ...learnableSkills.map((offer) => ({ ...offer, cost: SKILL_UNLOCK_COST, requiredNexo: 0 })),
    ...mentalOffers.map((offer) => ({ ...offer, cost: offer.cost, requiredNexo: offer.requiredNexo })),
  ].filter((offer) => !learnedNames.has(offer.name));
  const xpToNextLevel = state.player.level * 100;
  return <div className="content-panel">
    <div className="section-intro"><div><div className="eyebrow">FICHA // CRECIMIENTO POR USO Y DECISIÓN</div><h2>Progresión no lineal</h2><p>Los rangos describen práctica; el equipo conserva su peso en cada resolución. Nexo {state.player.attributes.nexo} · capacidad de vínculos {getBondedCreatureCapacity(state.player.attributes)}.</p></div><div className="progression-level"><Badge tone="teal">NIVEL {state.player.level}</Badge><span>{state.player.xp} / {xpToNextLevel} XP</span><i role="progressbar" aria-label="Experiencia del siguiente nivel" aria-valuemin={0} aria-valuemax={xpToNextLevel} aria-valuenow={Math.min(state.player.xp, xpToNextLevel)}><b style={{ transform: `scaleX(${percent(state.player.xp, xpToNextLevel) / 100})` }} /></i></div></div>
    <div className="branch-grid">{branches.map(({ id, name, desc, icon: Icon }) => <div className="branch-card" key={id}><div className="branch-icon"><Icon size={17} /></div><b>{name}</b><span>{desc}</span><small>{state.player.skills.filter((skill) => skill.branch === id).length} habilidades</small></div>)}</div>
    <div className="subhead skill-heading"><div><div className="eyebrow">ATRIBUTOS // MÉTODOS DE MEJORA</div><h3>Práctica y desarrollo</h3></div><Badge tone="teal">Nexo compartido</Badge></div>
    <div className="attribute-training-grid">
      {ATTRIBUTE_KEYS.map((attribute) => {
        const value = state.player.attributes[attribute];
        const xp = state.player.attributeXp?.[attribute] ?? 0;
        const threshold = 100 + value * 50;
        return <div className="attribute-training-row" key={attribute}>
          <div className="attribute-training-copy"><b>{ATTRIBUTE_LABELS[attribute]}</b><span>Valor {value} · práctica {xp}/{threshold}</span></div>
          <div className="attribute-training-actions">
            {ATTRIBUTE_TRAINING_METHODS.map((method) => {
              const cost = getAttributeTrainingCost(attribute, value, method.id);
              const disabled = Boolean(state.expedition) || state.player.credits < cost.credits || state.player.stamina < cost.stamina;
              return <ActionButton key={method.id} title={method.description} onClick={() => act({ type: 'trainAttribute', attribute, method: method.id })} disabled={disabled}>{method.name}</ActionButton>;
            })}
          </div>
        </div>;
      })}
    </div>
    <div className="skill-unlocks scroll-region" aria-label="Especializaciones disponibles" role="region" tabIndex={0}>
      {branches.map(({ id, name }) => {
        const offers = availableSkills.filter((skill) => skill.branch === id);
        return <section className="skill-unlock-branch" key={id}><div className="skill-unlock-head"><b>{name}</b><span>{offers.length} nodos abiertos</span></div>
          {offers.length ? offers.map((skill) => {
            const lockedByNexo = state.player.attributes.nexo < skill.requiredNexo;
            return <div className="skill-unlock-row" key={skill.name}><div><b>{skill.name}</b><small>{skill.description}</small></div><ActionButton icon={Plus} onClick={() => act({ type: 'learnSkill', name: skill.name })} disabled={lockedByNexo || state.player.credits < skill.cost || Boolean(state.expedition)}>{lockedByNexo ? `Nexo ${skill.requiredNexo}` : `Aprender · ${skill.cost} CR`}</ActionButton></div>;
          }) : <p className="unlock-empty">Todas las aptitudes de esta rama están adquiridas.</p>}
        </section>;
      })}
    </div>
    <div className="subhead skill-heading"><div><div className="eyebrow">APTITUDES REGISTRADAS</div><h3>Entrenamiento</h3></div><Badge tone="amber">25 CR / sesión</Badge></div>
    <div className="skill-list scroll-region" role="region" aria-label="Aptitudes registradas" tabIndex={0}>{state.player.skills.map((skill) => {
      const mentalOffer = skill.branch === 'mente' ? findWorldMentalSkillOffer(state.themeId, state.seed, skill.name) : undefined;
      const threshold = skill.branch === 'mente' ? getMentalSkillXpThreshold(mentalOffer, skill.rank) : Math.max(20, skill.rank * 20);
      return <div className="skill-row" key={skill.id}><div className="skill-symbol"><Activity size={15} /></div><div className="skill-copy"><b>{skill.name}</b><span>{skill.description}</span></div><div className="skill-rank"><small>RANGO</small><b>{skill.rank}</b><i>{skill.xp}/{threshold} XP</i></div><ActionButton icon={ChevronRight} onClick={() => act({ type: 'train', skillId: skill.id })} disabled={state.player.credits < 25}>Entrenar</ActionButton></div>;
    })}</div>
    <div className="subhead skill-heading"><div><div className="eyebrow">LEGADO BIOLÓGICO</div><h3>Poderes de criaturas</h3></div><Badge tone="amber">{beastPowers.length}/{MAX_BEAST_POWERS}</Badge></div>
    {beastPowers.length ? <div className="beast-power-list">{beastPowers.map((power) => <article className="beast-power-row" key={power.id}><div><b>{power.name}</b><span>{power.sourceSpecies} · {power.lineage} · rango {power.lineageTier}</span></div><Badge tone="teal">+{power.bonus} {power.attribute}</Badge></article>)}</div> : <div className="quiet-empty">Vincula una criatura debilitada en el bestiario para heredar una de sus capacidades. Límite: {MAX_BEAST_POWERS} poderes.</div>}
    <div className="subhead skill-heading"><div><div className="eyebrow">CAPACIDAD CORPORAL {state.player.cyberwareLoad}/{state.player.cyberwareLimit}</div><h3>Implantes disponibles</h3></div><Cpu size={18} /></div>
    {implants.length > 0 ? implants.map((item) => <div className="implant-row" key={item.id}><div><b>{item.name}</b><span>{item.description} · {Object.entries(item.stats).filter(([key]) => ['fuerza', 'reflejos', 'ingenio', 'temple', 'sintonia', 'nexo', 'radiation'].includes(key)).map(([key, value]) => `+${value} ${key}`).join(' · ')}</span></div><ActionButton icon={Plus} tone="primary" onClick={() => act({ type: 'installCyberware', itemId: item.id })}>Instalar</ActionButton></div>) : <div className="quiet-empty">No llevas implantes sin instalar. Los puestos del mercado pueden ofrecer hardware compatible.</div>}
    {state.player.installedCyberware.length > 0 && <div className="installed-list"><b>INTEGRADOS</b>{state.player.installedCyberware.map((item) => <Badge key={item.id} tone="teal">{item.name}</Badge>)}</div>}
  </div>;
}

function RightRail({ state, onPanel, act }: { state: GameState; onPanel: (panel: PanelId) => void; act: (action: GameAction) => void }) {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const recentEvents = state.events.slice(-24);
  const eventsRef = useRef<HTMLDivElement>(null);
  const followsLatestEventRef = useRef(true);
  const [followingLatestEvent, setFollowingLatestEvent] = useState(true);
  const newestEventId = recentEvents[recentEvents.length - 1]?.id;
  const contacts = state.npcs.filter((npc) => npc.alive && npc.locationId === state.currentLocationId).slice(0, 4);
  const nearestScar = state.scars.find((scar) => isScarAccessible(scar) && scar.discovered);
  useEffect(() => {
    const list = eventsRef.current;
    if (list && followsLatestEventRef.current) list.scrollTop = list.scrollHeight;
  }, [newestEventId]);
  useEffect(() => {
    const keepLatestVisible = () => {
      const list = eventsRef.current;
      if (list && followsLatestEventRef.current) list.scrollTop = list.scrollHeight;
    };
    window.addEventListener('resize', keepLatestVisible);
    return () => window.removeEventListener('resize', keepLatestVisible);
  }, []);
  const updateEventFollowState = () => {
    const list = eventsRef.current;
    if (!list) return;
    const followsLatest = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    followsLatestEventRef.current = followsLatest;
    setFollowingLatestEvent(followsLatest);
  };
  const showLatestEvent = () => {
    const list = eventsRef.current;
    if (!list) return;
    followsLatestEventRef.current = true;
    setFollowingLatestEvent(true);
    list.scrollTop = list.scrollHeight;
  };
  const theme = getWorldTheme(state.themeId);
  return <aside className="right-rail scroll-region">
    <section className="signal-card panel-card"><div className="signal-head"><div><div className="section-overline">SEÑAL DE {theme.terms.scar.toUpperCase()}</div><b>{nearestScar?.name ?? 'Sin lectura activa'}</b></div><div className={`signal-icon ${nearestScar && nearestScar.instability > 65 ? 'hot' : ''}`}><Radio size={16} /></div></div>{nearestScar ? <><div className="signal-line"><span>INESTABILIDAD</span><b>{nearestScar.instability}%</b></div><div className="mini-meter"><i style={{ width: `${nearestScar.instability}%` }} /></div><span className="signal-sub">{nearestScar.dimension} · {nearestScar.state}</span><button className="text-link" onClick={() => onPanel('cicatrices')}>ABRIR INFORME <ChevronRight size={12} /></button></> : <><p className="signal-empty">No hay lecturas verificadas en tu registro.</p><button className="text-link" onClick={() => act({ type: 'scan' })}>ESCANEAR SECTOR <ChevronRight size={12} /></button></>}</section>
    <section className="right-card panel-card"><div className="section-overline">SECTOR ACTUAL <span>{theme.name.toUpperCase()}</span></div><h3>{location?.name ?? 'Sin coordenadas'}</h3><p>{location?.description ?? 'El registro del sector no está disponible.'}</p><div className="terrain-details"><span><MapPin size={13} />{location?.environment ?? 'desconocido'}</span><span><Activity size={13} />riesgo {location?.danger ?? 0}/10</span></div><button className="sector-link" onClick={() => onPanel('mapa')}>Abrir mapa <ChevronRight size={13} /></button></section>
    <section className="world-pulse panel-card"><div className="section-overline">MUNDO EN MOVIMIENTO <span className="pulse-dot" /></div><div className="world-pulse-events scroll-region" ref={eventsRef} onScroll={updateEventFollowState} role="log" aria-label="Eventos recientes del mundo, del más antiguo al más reciente" aria-live="polite" aria-relevant="additions" aria-atomic="false" tabIndex={0}>{recentEvents.length > 0 ? recentEvents.map((event) => <div className="pulse-event" key={event.id}><span className={`pulse-type ${event.kind}`} /><div><b>{event.title}</b><p>{event.description}</p></div></div>) : <p className="signal-empty">Aún no hay cambios fuera de tu registro.</p>}</div><div className="world-pulse-actions">{!followingLatestEvent && <button className="text-link" onClick={showLatestEvent}>IR AL MÁS RECIENTE <ChevronRight size={12} /></button>}<button className="text-link" onClick={() => onPanel('mundo')}>VER BITÁCORA · {state.events.length} EVENTOS <ChevronRight size={12} /></button></div></section>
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
    <div className="settings-bottom"><span>Semilla · {state.seed} · Día {state.day} · {String(state.hour).padStart(2, '0')}:00 · {state.actionCount} acciones</span><button className="danger-link" onClick={onNew}>Volver al Nexo y abrir otro mundo</button></div>
  </section></div>;
}

function CommandDock({ onSubmit, busy, repeatCooldowns }: { onSubmit: (text: string) => void | Promise<boolean>; busy: boolean; repeatCooldowns?: Record<string, number> }) {
  const [command, setCommand] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const activeCooldowns = Object.entries(repeatCooldowns ?? {})
    .map(([key, until]) => [key, getRepeatCooldownRemaining(until, now)] as const)
    .filter(([, remaining]) => remaining > 0)
    .sort((left, right) => right[1] - left[1]);
  useEffect(() => {
    const hasActive = Object.values(repeatCooldowns ?? {}).some((until) => until > Date.now());
    if (!hasActive) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (!Object.values(repeatCooldowns ?? {}).some((until) => until > current)) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [repeatCooldowns]);
  const repeatToken = parseRepeatCommand(command.trim());
  const repeatKey = repeatToken ? getRepeatCommandKey(repeatToken.cleanText) : undefined;
  const blockedRemaining = repeatKey ? getRepeatCooldownRemaining(repeatCooldowns?.[repeatKey], now) : 0;
  const repeatBlocked = Boolean(repeatToken) && blockedRemaining > 0;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = command.trim();
    if (!text || busy || repeatBlocked) return;
    const accepted = await onSubmit(text);
    if (accepted !== false) setCommand('');
  };
  return <div className="command-dock">
    <div className="command-hint"><Terminal size={14} /><span>COMANDO / INTENCIÓN</span><small>×{REPEAT_COOLDOWN_REFERENCE_QUANTITY} = {formatRepeatDuration(REPEAT_COOLDOWN_REFERENCE_MS)} de temporizador</small></div>
    {activeCooldowns.length > 0 && <div className="command-cooldown" role="status">
      <span><Clock3 size={12} />TEMPORIZADOR ×N POR COMANDO</span>
      <div className="command-cooldown-list">
        {activeCooldowns.slice(0, 3).map(([key, remaining]) => <div className="command-cooldown-row" key={key}><span>{key}</span><b>{formatRepeatDuration(remaining)}</b></div>)}
        {activeCooldowns.length > 3 && <small>+{activeCooldowns.length - 3} comandos más</small>}
      </div>
    </div>}
    <form onSubmit={submit}><span className="prompt-symbol">&gt;_</span><input value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Escribe: escanear, explorar, extraer, descansar…" aria-label="Comando del juego" disabled={busy} /><button type="submit" disabled={!command.trim() || busy || repeatBlocked} title={repeatBlocked ? `Espera ${formatRepeatDuration(blockedRemaining)} para volver a usar «${repeatToken?.cleanText}» con ×N.` : undefined}>{busy ? <Activity size={16} className="spin" /> : <ChevronRight size={17} />}<span>EJECUTAR</span></button></form>
  </div>;
}

function PanelView({ state, selectedPanel, act }: { state: GameState; selectedPanel: PanelId; act: (action: GameAction) => void }) {
  switch (selectedPanel) {
    case 'mundo': return <WorldPanel state={state} />;
    case 'inventario': return <InventoryPanel state={state} act={act} />;
    case 'fabricacion': return <CraftingPanel state={state} act={act} />;
    case 'investigacion': return <ResearchPanel state={state} act={act} />;
    case 'mapa': return <MapPanel state={state} act={act} />;
    case 'bestiario': return <BestiaryPanel state={state} act={act} />;
    case 'facciones': return <FactionsPanel state={state} act={act} />;
    case 'mercado': return <MarketPanel state={state} act={act} />;
    case 'misiones': return <MissionsPanel state={state} act={act} />;
    case 'cicatrices': return <ScarsPanel state={state} act={act} />;
    case 'progresion': return <ProgressionPanel state={state} act={act} />;
  }
}

function LocalGameApp({ multiplayer, initialGame, initialLegacyPresentation, onExitToNexo }: {
  multiplayer?: MultiplayerGameSession;
  initialGame?: GameState;
  initialLegacyPresentation?: unknown;
  onExitToNexo?: () => void;
}) {
  const [game, setGame] = useState<GameState | null>(initialGame ?? null);
  const [presentation, setPresentation] = useState<PresentationState>(() => createDefaultPresentationState());
  const backupInputRef = useRef<HTMLInputElement>(null);
  const presentationStoredRef = useRef(false);
  const gameRef = useRef<GameState | null>(initialGame ?? null);
  const [loading, setLoading] = useState(!initialGame && !multiplayer);
  const [presentationReady, setPresentationReady] = useState(false);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveState, setSaveState] = useState<'loading' | 'saved' | 'saving' | 'error'>(initialGame || multiplayer ? 'saved' : 'loading');
  const [lastRoll, setLastRoll] = useState<ActionOutcome['roll']>();
  const location = useMemo(() => game?.locations.find((entry) => entry.id === game.currentLocationId), [game]);
  gameRef.current = game;

  useEffect(() => {
    let active = true;
    if (multiplayer) {
      setGame(multiplayer.initialGame);
      setSaveState('saved');
      setLoading(false);
      return () => { active = false; };
    }
    const storedPreferences = readPresentationPreferences();
    let nextPresentation = storedPreferences.value;
    presentationStoredRef.current = storedPreferences.hasStored;
    if (!storedPreferences.hasStored && initialLegacyPresentation) {
      nextPresentation = restoreLegacyPresentation(initialLegacyPresentation);
      presentationStoredRef.current = true;
    }
    setPresentation(nextPresentation);
    setPresentationReady(true);

    if (initialGame) {
      void advanceLocalWorldClock(initialGame).then((advanceElapsed) => {
        if (!active) return;
        setGame(advanceElapsed ? advanceElapsed(initialGame) : initialGame);
        setLoading(false);
        setSaveState('saved');
      }).catch((error: unknown) => {
        if (!active) return;
        setGame(initialGame);
        setLoading(false);
        setToast(error instanceof Error ? error.message : 'No se pudo actualizar el reloj local.');
      });
      return () => { active = false; };
    }

    void loadGame().then(async (loaded) => {
      if (!active) return;
      if (!storedPreferences.hasStored && loaded?.legacyPresentation) {
        nextPresentation = restoreLegacyPresentation(loaded.legacyPresentation);
        presentationStoredRef.current = true;
        setPresentation(nextPresentation);
      }
      const advanceElapsed = loaded ? await advanceLocalWorldClock(loaded.state) : null;
      if (!active) return;
      setGame(loaded ? advanceElapsed ? advanceElapsed(loaded.state) : loaded.state : null);
      setLoading(false);
      setSaveState(loaded ? 'saved' : 'loading');
    }).catch((error: unknown) => {
      if (!active) return;
      setPresentationReady(true);
      setToast(error instanceof Error ? error.message : 'No se pudo abrir el guardado local.');
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!game || multiplayer) return;
    const seed = game.seed;
    const timer = window.setInterval(() => {
      const current = gameRef.current;
      if (!current || current.seed !== seed) return;
      void advanceLocalWorldClock(current).then((advanceElapsed) => {
        if (advanceElapsed) setGame((latest) => latest && latest.seed === seed ? advanceElapsed(latest) : latest);
      }).catch((error: unknown) => setToast(error instanceof Error ? error.message : 'No se pudo actualizar el reloj local.'));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [game?.seed, multiplayer?.worldId]);

  useEffect(() => {
    if (!multiplayer) return;
    let active = true;
    const sendHeartbeat = () => {
      void multiplayer.heartbeat().catch((error: unknown) => {
        if (active) setToast(error instanceof Error ? `Presencia multijugador: ${error.message}` : 'No se pudo actualizar la presencia multijugador.');
      });
    };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [multiplayer?.worldId, multiplayer?.characterId, multiplayer?.heartbeat]);

  useEffect(() => {
    if (!presentationReady || !presentationStoredRef.current) return;
    writePresentationPreferences(presentation);
  }, [presentation, presentationReady]);

  useEffect(() => {
    if (!game || multiplayer) return;
    setSaveState('saving');
    void saveGame(game).then(() => {
      setSaveState('saved');
    }).catch((error: unknown) => {
      setSaveState('error');
      setToast(error instanceof Error ? error.message : 'No se pudo guardar la partida.');
    });
  }, [game, multiplayer]);

  useEffect(() => {
    if (multiplayer) setGame(multiplayer.initialGame);
  }, [multiplayer?.initialGame]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const changePanel = useCallback((selectedPanel: PanelId) => {
    presentationStoredRef.current = true;
    setPresentation((current) => ({ ...current, selectedPanel }));
  }, []);

  const backToNexo = useCallback(() => {
    if (multiplayer) {
      multiplayer.onExitToLobby();
      return;
    }
    onExitToNexo?.();
  }, [multiplayer, onExitToNexo]);

  const act = useCallback(async (action: GameAction): Promise<boolean> => {
    if (!game || busy || game.player.health <= 0) return false;
    setBusy(true);
    try {
      const outcome = multiplayer
        ? await multiplayer.performAction(action)
        : (await import('../application/actions')).performGameAction(game, action);
      setLastRoll(outcome.roll);
      const next = outcome.state;
      if (next.actionCount === game.actionCount) {
        if (outcome.heading === 'Acción bloqueada') setToast(outcome.narrative);
        return false;
      }
      // Commit deterministic mechanics first: the autosave effect runs before any remote narration await.
      setGame(next);
      const narration = await narrateOutcome(outcome, next, presentation.narratorSettings);
      if (narration.source === 'lmstudio' && !multiplayer) {
        setGame((current) => {
          if (!current || current.actionCount !== next.actionCount) return current;
          const timeLabel = `Día ${current.day} · ${String(current.hour).padStart(2, '0')}:00`;
          const scene = { id: `lm-narration-${current.seed}-${current.actionCount}`, tick: current.worldTick, timeLabel, kind: 'narracion' as const, text: narration.text, tags: ['Coda · LM Studio'] };
          return { ...current, journal: [...current.journal, scene].slice(-180) };
        });
      }
      if (narration.warning) setToast(narration.warning);
      else if (outcome.heading === 'Acción bloqueada') setToast(outcome.narrative);
      return true;
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'La acción no pudo resolverse.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [game, busy, presentation.narratorSettings, multiplayer]);

  const submitCommand = useCallback(async (text: string): Promise<boolean> => {
    const panel = parsePanelNavigation(text);
    if (panel) {
      changePanel(panel);
      return true;
    }
    return act({ type: 'command', text });
  }, [act, changePanel]);

  const updateNarratorSettings = useCallback((narratorSettings: PresentationState['narratorSettings']) => {
    presentationStoredRef.current = true;
    setPresentation((current) => ({ ...current, narratorSettings }));
  }, []);

  const newGame = useCallback(() => {
    backToNexo();
  }, [backToNexo]);

  const importFile = useCallback((file: File) => {
    if (multiplayer) {
      setToast('Los respaldos locales no se pueden importar directamente a un mundo compartido.');
      return;
    }
    void importGame(file).then((loaded) => {
      resetLocalWorldClock(loaded.state.seed);
      setGame(loaded.state);
      if (!presentationStoredRef.current && loaded.legacyPresentation) {
        presentationStoredRef.current = true;
        setPresentation(restoreLegacyPresentation(loaded.legacyPresentation));
      }
      setSettingsOpen(false);
      setToast('Respaldo importado y guardado en este navegador.');
    }).catch((error: unknown) => setToast(error instanceof Error ? error.message : 'No se pudo importar el respaldo.'));
  }, [multiplayer]);

  const backupPicker = <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) importFile(file); event.currentTarget.value = ''; }} />;
  const openBackupPicker = () => backupInputRef.current?.click();

  if (loading) return <div className="boot-screen"><div className="boot-symbol"><img src="/scar-mark.svg" alt="" /></div><span>ABRIENDO UMBRAL</span><div className="boot-line"><i /></div></div>;
  if (!game) return <>{backupPicker}<div className="boot-screen"><div className="boot-symbol"><img src="/scar-mark.svg" alt="" /></div><span>NO HAY MUNDO ACTIVO</span><div className="boot-line"><i /></div><button className="action-button primary" type="button" onClick={backToNexo}>Volver al Nexo</button></div></>;
  const theme = getWorldTheme(game.themeId);
  const professionLabel = worldProfessionLabel(theme, game.player.profession);

  if (game.player.health <= 0) return <>{backupPicker}<div className="death-screen" data-theme={theme.id} style={worldThemeVars(theme)}><img src="/scar-mark.svg" alt="" /><div className="eyebrow">SEÑAL BIOMÉTRICA // SIN RESPUESTA</div><h1>El umbral<br /><em>cobró su precio.</em></h1><p>{game.player.name} llegó a integridad cero. {multiplayer ? 'El personaje quedó archivado en el mundo compartido.' : 'La última acción y el registro de muerte quedaron guardados localmente.'}</p><div className="death-actions"><ActionButton icon={Download} onClick={() => exportGame(game)}>Exportar registro</ActionButton>{!multiplayer && <ActionButton icon={Upload} onClick={openBackupPicker}>Importar respaldo</ActionButton>}<ActionButton icon={Plus} tone="primary" onClick={newGame}>{multiplayer ? 'Volver a personajes' : 'Volver al Nexo'}</ActionButton></div></div></>;

  return <div className="game-shell" data-theme={theme.id} style={worldThemeVars(theme)}>
    <header className="topbar">
      <div className="brand-lockup compact"><img src="/scar-mark.svg" alt="" /><div><b>CAZADORES</b><span>DE {theme.terms.scars.toUpperCase()}</span></div></div>
      <div className="top-divider" />
      <div className="top-location"><span className="location-mark"><MapPin size={15} /></span><div><small>POSICIÓN</small><b>{location?.name ?? 'SECTOR INDEFINIDO'}</b></div><span className="top-region">{location?.region}</span></div>
      <div className="top-status"><div className="time-status" title="Una hora del mundo equivale a cinco minutos reales"><Clock3 size={14} /><span>DÍA {String(game.day).padStart(2, '0')} · {String(game.hour).padStart(2, '0')}:00</span></div><div className="save-status"><span className={`save-led ${saveState === 'error' ? 'error' : ''}`} />{multiplayer ? 'MUNDO SINCRONIZADO' : saveState === 'saving' ? 'GUARDANDO' : saveState === 'error' ? 'ERROR DE GUARDADO' : 'ESTADO GUARDADO'}</div></div>
      <button className="icon-button top-icon" title="Exportar partida" aria-label="Exportar partida" onClick={() => exportGame(game)}><Download size={16} /></button>
      {multiplayer
        ? <button className="icon-button top-icon" title="Volver a selección de personajes" aria-label="Volver a selección de personajes" onClick={multiplayer.onExitToLobby}><Users size={17} /></button>
        : <button className="icon-button top-icon" title="Configuración y respaldos" aria-label="Configuración y respaldos" onClick={() => setSettingsOpen(true)}><Settings size={17} /></button>}
    </header>
    <div className="game-layout">
      <PlayerRail state={game} selectedPanel={presentation.selectedPanel} onPanel={changePanel} />
      <main className="main-column">
        <div className="main-heading"><div><div className="eyebrow"><span className="scan-light" /> {theme.era} // DÍA {game.day} · {String(game.hour).padStart(2, '0')}:00</div><h1 key={presentation.selectedPanel}>{panelTitles[presentation.selectedPanel]}</h1></div><div className="main-heading-actions"><Badge tone="teal">{professionLabel}</Badge><Badge>{theme.name}</Badge>{game.expedition && <Badge tone="danger"><span className="live-dot danger-dot" /> EXPEDICIÓN ACTIVA</Badge>}</div></div>
        <div className="main-panel" key={presentation.selectedPanel}><PanelView state={game} selectedPanel={presentation.selectedPanel} act={(action) => void act(action)} /></div>
        {lastRoll && <div className={`last-roll ${lastRoll.success ? 'success' : 'failure'}`}><div className="roll-icon"><Crosshair size={15} /></div><div><small>RESOLUCIÓN DEL MOTOR · {lastRoll.label}</small><b>{lastRoll.total} <i>vs</i> {lastRoll.target} <span>{lastRoll.success ? 'ÉXITO' : 'FALLO'}</span></b></div><button onClick={() => setLastRoll(undefined)} aria-label="Cerrar resultado"><X size={14} /></button></div>}
        <div className="quick-actions"><span>ACCIONES DIRECTAS</span>{game.expedition ? <><button onClick={() => void act({ type: 'exploreScar', mode: 'survey' })}><Eye size={14} />Analizar</button><button onClick={() => void act({ type: 'exploreScar', mode: 'salvage' })}><Backpack size={14} />Recuperar</button><button onClick={() => void act({ type: 'exploreScar', mode: 'hunt', combatStyle: 'melee' })}><Zap size={14} />Caza cuerpo a cuerpo</button><button className="extract-quick" onClick={() => void act({ type: 'extract' })}><Zap size={14} />Extraer</button></> : <><button onClick={() => void act({ type: 'scan' })}><ScanLine size={14} />Escanear {theme.terms.scar}</button><button onClick={() => void act({ type: 'scout' })}><MapIcon size={14} />Explorar ruta</button><button onClick={() => void act({ type: 'forage' })}><Hexagon size={14} />Buscar recursos</button><button onClick={() => void act({ type: 'searchFauna' })}><Eye size={14} />Buscar fauna</button><button onClick={() => void act({ type: 'wait' })}><Clock3 size={14} />Esperar / recuperar</button></>}</div>
        <CommandDock onSubmit={submitCommand} busy={busy} repeatCooldowns={game.repeatCooldowns} />
        <footer className="main-footer"><span>EL MOTOR RESUELVE · EL NARRADOR DESCRIBE</span><span>SEMILLA {game.seed} // {multiplayer ? 'MUNDO COMPARTIDO' : 'GUARDADO LOCAL'}</span></footer>
      </main>
      <RightRail state={game} onPanel={changePanel} act={(action) => void act(action)} />
    </div>
    {settingsOpen && !multiplayer && <SettingsModal state={game} presentation={presentation} onClose={() => setSettingsOpen(false)} onUpdate={updateNarratorSettings} onNew={newGame} onExport={() => exportGame(game)} onImport={importFile} />}
    {toast && <div className="toast-message" role="status"><Bell size={15} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Cerrar aviso"><X size={14} /></button></div>}
    <nav className="mobile-bottom-nav" aria-label="Sistemas del juego">{panels.map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} aria-current={presentation.selectedPanel === id ? 'page' : undefined} onClick={() => changePanel(id)} className={presentation.selectedPanel === id ? 'active' : ''}><Icon size={17} /><span>{label}</span></button>)}</nav>
  </div>;
}
