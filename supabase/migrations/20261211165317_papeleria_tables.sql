-- F8-T10: the school tables belong to the papelería vertical and take its prefix. No SQL function or view uses
-- them; only the vertical's routes do. Constraints and indexes keep their names (they are not part of any API).
alter table public.institutions rename to pap_institutions;
alter table public.school_grades rename to pap_grades;
alter table public.school_sections rename to pap_sections;
alter table public.school_lists rename to pap_lists;
alter table public.school_list_items rename to pap_list_items;
alter table public.school_list_item_brands rename to pap_list_item_brands;
