import { Eye, ScanLine } from 'lucide-react';
import type { GameState } from '../engine/types';
import type { GameAction } from '../engine/actions';
import { getWorldTheme } from '../engine/multiverse';
import { CRAFTING_RECIPES, getRecipeById } from '../engine/crafting';
import { RESEARCH_DOMAINS, RESEARCH_METHODS, getBlueprintRecipeIds, getFieldResearchSources, getResearchOpportunities, getResearchPreview, isBlueprintCompleted } from '../engine/research';
import { ActionButton, Badge, percent } from './widgets';

export default function ResearchPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const theme = getWorldTheme(state.themeId);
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
        const recipeNames = getBlueprintRecipeIds(project.blueprintId).map((recipeId) => getRecipeById(recipeId)?.name).filter(Boolean);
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
        return <div className="research-source-row" key={source.targetId}><div><b>{blueprint.title}</b><span>{kindLabel} · {source.name} · {source.detail} · {domainName} · dificultad {blueprint.difficulty} · {blueprint.requiredHours} h estimadas · {blueprint.description}</span></div><ActionButton icon={Eye} disabled={Boolean(state.expedition) || completed || active} title={state.expedition ? `No puedes estudiar el sector desde dentro de una ${theme.terms.scar}.` : completed ? 'Ya conoces este plano.' : active ? 'El proyecto ya está en curso.' : `Iniciar estudio de campo sobre ${source.name}`} onClick={() => act({ type: 'research', method: 'procedural', domain: source.domain, targetId: source.targetId, blueprintId: blueprint.id })}>{completed ? 'Completado' : active ? 'En curso' : 'Estudiar'}</ActionButton></div>;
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
        const recipeNames = getBlueprintRecipeIds(project.blueprintId).map((recipeId) => getRecipeById(recipeId)?.name).filter(Boolean);
        return <div className="research-source-row" key={project.id}><div><b>{project.title}</b><span>{recipeNames.join(' · ')} · {project.requiredHours} h de mundo</span></div><Badge tone="teal">COMPLETADO</Badge></div>;
      })}</div>
    </section>}
  </div>;
}
