// Rows of the pap_* tables as the /api/school routes return them (F9-T7).
export type Institution = {
  id: string;
  name: string;
  short_name: string | null;
  active: boolean;
};
export type Grade = {
  id: string;
  institution_id: string;
  level: string;
  name: string;
  sort_order: number;
  active: boolean;
};
export type Section = { id: string; grade_id: string; name: string; active: boolean };
export type SchoolList = {
  id: string;
  institution_id: string;
  grade_id: string;
  section_id: string;
  year: number;
  active: boolean;
  notes: string | null;
};
export type ListItem = {
  id: string;
  list_id: string;
  item_description: string;
  qty: number;
  notes: string | null;
  sort_order: number;
};
export type ItemBrand = {
  id: string;
  item_id: string;
  brand: string;
  is_default: boolean;
  product_id: string;
  product_name?: string;
};
