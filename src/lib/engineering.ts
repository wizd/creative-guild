// Pure types and helpers kept apart from schema.ts so browser components never bundle zod.

export type PcbMetricStatus = 'pass' | 'warn' | 'hold';
export type PcbImageSide = 'top' | 'bottom' | '3d_top' | '3d_bottom' | 'schematic';
export type PcbFabFileKind = 'gerber' | 'bom' | 'cpl' | 'dxf' | 'pdf';
export type QcGateStatus = 'design_verified' | 'bench_pending' | 'pass';
export type SoftwareUiViewport = 'desktop' | 'mobile' | 'oled' | 'hardware';

export type MediaPreview = {
  url: string;
  title_zh: string;
  title_en: string;
  caption_zh?: string;
  caption_en?: string;
  tag?: string;
};

export type SoftwareUiPreview = {
  url: string;
  viewport?: SoftwareUiViewport;
  title_zh: string;
  title_en: string;
  caption_zh?: string;
  caption_en?: string;
};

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
  model_gallery?: MediaPreview[];
  scene_previews?: ScenePreview[];
  pcb?: PcbSpec;
  assembly_gallery?: AssemblyGalleryItem[];
  software_ui?: SoftwareUiPreview[];
  wiring_routes?: WiringRoute[];
  pin_check?: PinCheckRow[];
  qc_gates?: QcGate[];
};

export type EngineeringFlags = {
  has_lceda_pcb: boolean;
  has_pcb_3d: boolean;
  has_assembly_gallery: boolean;
  has_scene_previews: boolean;
  has_software_ui: boolean;
  has_model_gallery: boolean;
};

export function isPcb3dSide(side?: PcbImageSide): boolean {
  return side === '3d_top' || side === '3d_bottom';
}

export function isPcb3dImage(img: Pick<PcbImage, 'side'>): boolean {
  return isPcb3dSide(img.side);
}

const PCB_IMAGE_TIER: Record<PcbImageSide, number> = {
  '3d_top': 0,
  '3d_bottom': 0,
  top: 1,
  bottom: 1,
  schematic: 2,
};

const PCB_SIDE_ORDER: Record<PcbImageSide, number> = {
  '3d_top': 0,
  '3d_bottom': 1,
  top: 2,
  bottom: 3,
  schematic: 4,
};

/**
 * Sorts PCB images so 3D renders (`3d_top`, `3d_bottom`) always appear first,
 * followed by 2D copper views (`top`, `bottom`), then `schematic`.
 * Preserves relative order within each tier (keeping multi-board top/bottom pairs together).
 */
export function sortPcbImages(images: readonly PcbImage[]): PcbImage[] {
  return [...images].sort((a, b) => {
    const tierA = a.side ? (PCB_IMAGE_TIER[a.side] ?? 3) : 3;
    const tierB = b.side ? (PCB_IMAGE_TIER[b.side] ?? 3) : 3;
    return tierA - tierB;
  });
}

export function sortPcbSides(sides: readonly PcbImageSide[]): PcbImageSide[] {
  return [...sides].sort((a, b) => (PCB_SIDE_ORDER[a] ?? 99) - (PCB_SIDE_ORDER[b] ?? 99));
}

export function computeEngineeringFlags(spec: EngineeringSpec | null | undefined): EngineeringFlags {
  const pcb = spec?.pcb;
  // Only count as EasyEDA Fab-Ready PCB when fab_ready is explicitly true
  const has_lceda_pcb = Boolean(pcb && pcb.fab_ready === true);
  const has_pcb_3d = Boolean(pcb?.images?.some((img) => img.side === '3d_top' || img.side === '3d_bottom'));
  const has_assembly_gallery = Boolean(spec?.assembly_gallery && spec.assembly_gallery.length > 0);
  const has_scene_previews = Boolean(spec?.scene_previews && spec.scene_previews.length > 0);
  const has_software_ui = Boolean(spec?.software_ui && spec.software_ui.length > 0);
  const has_model_gallery = Boolean(spec?.model_gallery && spec.model_gallery.length > 0);
  return {
    has_lceda_pcb,
    has_pcb_3d,
    has_assembly_gallery,
    has_scene_previews,
    has_software_ui,
    has_model_gallery,
  };
}

export function hasAnyEngineeringContent(spec: EngineeringSpec | null | undefined): boolean {
  if (!spec) return false;
  return Boolean(
    (spec.model_gallery && spec.model_gallery.length > 0) ||
      (spec.scene_previews && spec.scene_previews.length > 0) ||
      spec.pcb ||
      (spec.assembly_gallery && spec.assembly_gallery.length > 0) ||
      (spec.software_ui && spec.software_ui.length > 0) ||
      (spec.wiring_routes && spec.wiring_routes.length > 0) ||
      (spec.pin_check && spec.pin_check.length > 0) ||
      (spec.qc_gates && spec.qc_gates.length > 0),
  );
}
