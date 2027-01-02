// Kept apart from schema.ts so that browser code can use these without bundling zod.
export const CATEGORIES = [
  '3d-print',
  'plush',
  'electronics',
  'mechanical',
  'hybrid',
  'online-service',
] as const;
export const PHASE_KEYS = ['design', 'prototype', 'manufacturing', 'product'] as const;
export const PHASE_STATUSES = ['done', 'in_progress', 'planned'] as const;
export const SORT_OPTIONS = ['newest', 'difficulty', 'cost'] as const;
export const ENGINEERING_FILTERS = [
  'pcb_3d',
  'lceda_pcb',
  'software_ui',
  'assembly_gallery',
  'scene_previews',
  'model_gallery',
] as const;

export type Category = (typeof CATEGORIES)[number];
export type PhaseKey = (typeof PHASE_KEYS)[number];
export type PhaseStatus = (typeof PHASE_STATUSES)[number];
export type SortOption = (typeof SORT_OPTIONS)[number];
export type EngineeringFilter = (typeof ENGINEERING_FILTERS)[number];
