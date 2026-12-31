import { useState } from 'react';
import { Plus, Wrench } from 'lucide-react';
import type { GameAction } from '../engine/actions';
import type { GameState, ItemCategory } from '../engine/types';
import { getWorldTheme } from '../engine/multiverse';
import { getCraftingAvailability, getCraftingMaterialCount, getCraftingRecipesForState, isRecipeUnlocked, type CraftingRecipe } from '../engine/crafting';
import { getBlueprintRecipeIds } from '../engine/research';
import { ActionButton, Badge } from './widgets';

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

export default function CraftingPanel({ state, act }: { state: GameState; act: (action: GameAction) => void }) {
  const location = state.locations.find((entry) => entry.id === state.currentLocationId);
  const [filter, setFilter] = useState<'all' | 'estructura' | ItemCategory>('all');
  const recipes = getCraftingRecipesForState(state.unlockedRecipeIds);
  const filtered = recipes.filter((recipe) => filter === 'all' || (filter === 'estructura' ? recipe.output.kind === 'building' : recipe.output.kind === 'item' && recipe.output.category === filter));
  const groups = new Map<string, CraftingRecipe[]>();
  for (const recipe of filtered) {
    const group = recipe.output.kind === 'building' ? 'Estructuras' : recipe.output.category.toUpperCase();
    groups.set(group, [...(groups.get(group) ?? []), recipe]);
  }
  return <div className="content-panel">
    <div className="section-intro"><div><h2>Fabricación y construcción</h2><p>Convierte recursos en equipo, suministros y estructuras. Los planos avanzados se habilitan mediante Investigación.</p></div><Badge tone="teal">{filtered.length} / {recipes.length} planos</Badge></div>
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
