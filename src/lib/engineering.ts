// Pure types and helpers kept apart from schema.ts so browser components never bundle zod.

export type PcbMetricStatus = 'pass' | 'warn' | 'hold';
export type PcbImageSide = 'top' | 'bottom' | '3d_top' | '3d_bottom' | 'schematic';
export type PcbFabFileKind = 'gerber' | 'bom' | 'cpl' | 'dxf' | 'pdf';
export type QcGateStatus = 'design_verified' | 'bench_pending' | 'pass';

export type ScenePreview = {
  url: string;
  title_zh: string;
  title_en: string;
  caption_zh?: string;
  caption_en?: string;
  resolution?: string;
};

export type PcbMetric = {
  label_zh: string;
  label_en: string;
  value: string;
  target?: string;
  status?: PcbMetricStatus;
};

export type PcbImage = {
  url: string;
  side?: PcbImageSide;
  title_zh: string;
  title_en: string;
  caption_zh?: string;
  caption_en?: string;
};

export type PcbFabFile = {
  name: string;
  url: string;
  kind?: PcbFabFileKind;
};

export type PcbSpec = {
  eda_tool?: string;
  lceda_url?: string;
  fab_ready?: boolean;
  revision?: string;
  board_size_mm?: string;
  layers?: number;
  thickness_mm?: string;
  copper_oz?: string;
  surface_finish?: string;
  erc_errors?: number;
  drc_errors?: number;
  summary_zh?: string;
  summary_en?: string;
  metrics?: PcbMetric[];
  images?: PcbImage[];
  fab_files?: PcbFabFile[];
};

export type AssemblyGalleryItem = {
  step?: number;
  url: string;
  title_zh: string;
  title_en: string;
  caption_zh?: string;
  caption_en?: string;
  resolution?: string;
};

export type WiringRoute = {
  group: string;
  from: string;
  to: string;
  length_mm?: string | number;
  connector?: string;
  note_zh?: string;
  note_en?: string;
};

export type PinCheckRow = {
  group: string;
  endpoint: string;
  pin: string;
  signal: string;
  note_zh?: string;
  note_en?: string;
};

export type QcGate = {
  gate: string;
  title_zh: string;
  title_en: string;
  criteria_zh: string;
  criteria_en: string;
  status?: QcGateStatus;
};

export type EngineeringSpec = {
  scene_previews?: ScenePreview[];
  pcb?: PcbSpec;
  assembly_gallery?: AssemblyGalleryItem[];
  wiring_routes?: WiringRoute[];
  pin_check?: PinCheckRow[];
  qc_gates?: QcGate[];
};

export type EngineeringFlags = {
  has_lceda_pcb: boolean;
  has_assembly_gallery: boolean;
  has_scene_previews: boolean;
};

export function computeEngineeringFlags(spec: EngineeringSpec | null | undefined): EngineeringFlags {
  const pcb = spec?.pcb;
  const has_lceda_pcb = Boolean(
    pcb &&
      (pcb.fab_ready ||
        pcb.lceda_url ||
        (pcb.images && pcb.images.length > 0) ||
        (pcb.fab_files && pcb.fab_files.length > 0) ||
        pcb.eda_tool),
  );
  const has_assembly_gallery = Boolean(spec?.assembly_gallery && spec.assembly_gallery.length > 0);
  const has_scene_previews = Boolean(spec?.scene_previews && spec.scene_previews.length > 0);
  return { has_lceda_pcb, has_assembly_gallery, has_scene_previews };
}

export function hasAnyEngineeringContent(spec: EngineeringSpec | null | undefined): boolean {
  if (!spec) return false;
  return Boolean(
    (spec.scene_previews && spec.scene_previews.length > 0) ||
      spec.pcb ||
      (spec.assembly_gallery && spec.assembly_gallery.length > 0) ||
      (spec.wiring_routes && spec.wiring_routes.length > 0) ||
      (spec.pin_check && spec.pin_check.length > 0) ||
      (spec.qc_gates && spec.qc_gates.length > 0),
  );
}
