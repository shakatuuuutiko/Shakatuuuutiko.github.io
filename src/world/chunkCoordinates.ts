export interface ChunkCoordinate {
  x: number;
  y: number;
}

export const LEGACY_CHUNK_ID = 'legacy';

export function getChunkId(x: number, y: number): string {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new Error('Las coordenadas del chunk deben ser enteros seguros.');
  return `chunk:${x}:${y}`;
}

export function parseChunkId(id: string): ChunkCoordinate | undefined {
  const match = /^chunk:(-?\d+):(-?\d+)$/.exec(id);
  if (!match) return undefined;
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return undefined;
  return { x, y };
}

export function getAdjacentChunkCoordinates({ x, y }: ChunkCoordinate): ChunkCoordinate[] {
  const neighbors: ChunkCoordinate[] = [];
  for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      if (offsetX !== 0 || offsetY !== 0) neighbors.push({ x: x + offsetX, y: y + offsetY });
    }
  }
  return neighbors;
}

export function getChunkNeighborhoodIds(id: string): string[] {
  const coordinate = parseChunkId(id);
  if (!coordinate && id === LEGACY_CHUNK_ID) {
    return [LEGACY_CHUNK_ID, ...getAdjacentChunkCoordinates({ x: 0, y: 0 }).map(({ x, y }) => getChunkId(x, y))];
  }
  if (!coordinate) return [];
  return [
    id,
    ...getAdjacentChunkCoordinates(coordinate).map(({ x, y }) => getChunkId(x, y)),
    LEGACY_CHUNK_ID,
  ];
}
