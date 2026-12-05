// R2 (customer_group_for_sale): the customer's group when it is active, otherwise the business default. The default
// was 'minorista' fixed in SQL; it is now tenant_settings.default_customer_group (F4-T3).
export const resolveCustomerGroup = (
  customerGroup: string | null | undefined,
  activeGroups: readonly string[],
  defaultGroup: string
): string => (customerGroup && activeGroups.includes(customerGroup) ? customerGroup : defaultGroup)
