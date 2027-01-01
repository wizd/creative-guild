// Kept apart from schema.ts so that browser code can use these without bundling zod.
export const CATEGORIES = [
  '3d-print',
  'plush',
  'papercraft',
  'electronics',
  'mechanical',
  'hybrid',
  'online-service',
] as const;
export const PHASE_KEYS = ['design', 'prototype', 'manufacturing', 'product'] as const;
export const PHASE_STATUSES = ['done', 'in_progress', 'planned'] as const;
export const SORT_OPTIONS = ['newest', 'difficulty', 'cost'] as const;
export const ENGINEERING_FILTERS = ['lceda_pcb', 'assembly_gallery', 'scene_previews'] as const;

export type Category = (typeof CATEGORIES)[number];
export type PhaseKey = (typeof PHASE_KEYS)[number];
export type PhaseStatus = (typeof PHASE_STATUSES)[number];
export type SortOption = (typeof SORT_OPTIONS)[number];
export type EngineeringFilter = (typeof ENGINEERING_FILTERS)[number];
