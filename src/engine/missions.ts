import type { GameState, Item, Mission, MissionObjectiveType } from './types';

export function missionObjectiveType(mission: Mission): MissionObjectiveType {
  return mission.objectiveType ?? 'visit';
}

export function missionProgress(mission: Mission): number {
  return Math.max(0, mission.progress ?? 0);
}

export function missionRequired(mission: Mission): number {
  return Math.max(1, mission.required ?? 1);
}

export function missionIsReady(mission: Mission): boolean {
  return missionProgress(mission) >= missionRequired(mission);
}

export function recordMissionProgress(
  state: GameState,
  objectiveType: MissionObjectiveType,
  locationId: string,
  targetKey?: string,
  amount = 1,
): Mission[] {
  const changed: Mission[] = [];
  for (const mission of state.missions) {
    if (mission.status !== 'activa' || missionObjectiveType(mission) !== objectiveType) continue;
    if (mission.targetLocationId && mission.targetLocationId !== locationId) continue;
    if (mission.targetKey && mission.targetKey !== targetKey) continue;
    const before = missionProgress(mission);
    mission.progress = Math.min(missionRequired(mission), before + Math.max(1, amount));
    if (mission.progress > before) changed.push(mission);
  }
  return changed;
}

function matchesRecoveryTarget(mission: Mission, item: Item): boolean {
  if (mission.targetKey === 'material') return item.category === 'material';
  if (mission.targetKey === 'tecnologia') {
    return item.category === 'dispositivo' || item.category === 'ciberware' || item.category === 'reliquia';
  }
  return item.category === 'material' || item.category === 'dispositivo' || item.category === 'ciberware' || item.category === 'reliquia';
}

export function recordRecoveredMissionProgress(state: GameState, originLocationId: string, items: readonly Item[]): Mission[] {
  const changed: Mission[] = [];
  if (items.length === 0) return changed;
  for (const mission of state.missions) {
    if (mission.status !== 'activa' || missionObjectiveType(mission) !== 'recover') continue;
    if (mission.targetLocationId && mission.targetLocationId !== originLocationId) continue;
    const matching = items.find((item) => matchesRecoveryTarget(mission, item));
    if (!matching) continue;
    const before = missionProgress(mission);
    mission.progress = Math.min(missionRequired(mission), before + matching.quantity);
    if (mission.progress > before) changed.push(mission);
  }
  return changed;
}
