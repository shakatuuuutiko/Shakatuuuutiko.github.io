export interface NarratorSettings {
  mode: 'local' | 'lmstudio';
  baseUrl: string;
  model: string;
  enabled: boolean;
}

export const DEFAULT_NARRATOR_SETTINGS: NarratorSettings = {
  mode: 'local',
  baseUrl: 'http://localhost:1234/v1',
  model: '',
  enabled: false,
};
