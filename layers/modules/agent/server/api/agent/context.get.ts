import { defineEventHandler, getHeader } from 'h3'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { getAgentModes, requireAgentCredential, requireSeller, SELLER_SESSION_HEADER } from '../../http/agent'

export default defineEventHandler(async (event) => {
  const tenantId = await requireAgentCredential(event)
  // Currency and locale of the credential's business (D54).
  const { data: settings } = await getSupabaseAdminClient().from('tenant_settings').select('currency, locale').eq('tenant_id', tenantId).maybeSingle()
  // With a seller session the context confirms who is selling; an invalid session is a 403.
  const seller = getHeader(event, SELLER_SESSION_HEADER) ? await requireSeller(event) : null
  const config = useRuntimeConfig(event)
  return {
    system_id: 'pos',
    version: '2.0',
    context: {
      description: 'THRANDUIL, POS de papelería. El agente interno interpreta pedidos, consulta productos y registra ventas con precios y existencias reales a nombre del vendedor identificado.',
      instructions: [
        'Cada vendedor se identifica con su propio usuario del POS en la página de vinculación; nunca pidas ni escribas contraseñas en el chat.',
        'Envía el pedido completo literalmente: productos, cantidades, presentación y forma de pago. El POS busca los productos y calcula los precios; no inventes productos, cantidades, precios ni stock.',
        'Si el pedido es inequívoco, el POS registra la venta de inmediato y responde completed con su referencia. No hay paso de confirmación.',
        'Si no se indica la forma de pago, el POS registra efectivo; no la preguntes. Si el vendedor dice otra (Yape, transferencia…), inclúyela literal.',
        'Si el POS no puede decidir (varias coincidencias, cantidad dudosa, forma de pago no disponible, stock insuficiente), guarda una venta por confirmar y responde pending_review con su referencia y lo pendiente. Esa venta NO está registrada: se valida después en el POS y su stock queda reservado.',
        'Para completar o anular una venta por confirmar desde el chat, envía el dato literal con respond_to_system usando su operation_id y un request_id nuevo; «cancelar» la anula.',
        'Responde cada venta con un resumen corto y siempre igual: el estado (✅ VENTA REGISTRADA o 🟡 POR CONFIRMAR, no registrada) con su referencia; una tabla con #, producto, cantidad, precio unitario y total; y el total con la forma de pago. Usa los nombres y montos del POS, sin calcularlos. Una línea con duda lleva ❓, sin precio, y el total es TOTAL PARCIAL.',
        'pending_review con result.next_step = "ask_seller_once": añade «Falta:» con un punto numerado por duda, en una línea y en lenguaje de tienda, con las opciones del POS como a), b), c) y una última opción «Ninguna: que lo vea el encargado». Termina con un ejemplo de respuesta («1a, 2b»). Al responder, envía UNA corrección con respond_to_system y los nombres de los productos elegidos, no las letras. Si para un producto eligió que lo vea el encargado, dilo así en el texto; si lo eligió para todos, no envíes nada. Nunca propongas quitar un producto: eso solo lo decide el vendedor.',
        'pending_review con result.next_step = "left_for_review": ya se usó la corrección. No preguntes más: muestra el resumen y di «Queda guardada; el encargado la completa en Ventas por confirmar. Puedes seguir con otra venta». Solo si el vendedor, por su cuenta, dicta otro cambio para esa venta, envíalo.',
        'Comunica siempre las alertas de stock bajo o agotado que devuelva el POS.',
        'Usa un UUID nuevo por mensaje. En un reintento reutiliza exactamente el mismo request_id y contenido. pending no significa venta realizada.',
        'Solo completed con referencia acredita una venta registrada. Conserva la referencia que devuelve el POS.',
        'Un completed con result.kind = "catalog_answer" solo responde una consulta del catálogo (existencia, precio o stock): NO es una venta.',
        'Si no se indica la cantidad, el POS vende 1. Si el vendedor dicta un precio («a 4 soles»), inclúyelo literal en el texto: si es distinto al de lista, la venta queda por confirmar (no se registra) y un encargado la aprueba a ese precio.',
        'Si no se indica un cliente específico, se registra una venta al público sin cliente asociado.'
      ],
      capabilities: ['register_sale', 'pending_review_sale', 'cancel_sale', 'stock_alerts'],
      locale: settings?.locale ?? 'es-PE',
      currency: settings?.currency ?? 'PEN',
      identification: 'required',
      seller: seller ? { name: seller.name, role: seller.role } : null,
      execution_configured: String(config.posAgentSessionKey || '').length >= 32,
      interpretation_configured: Boolean(config.openaiApiKey),
      dry_run: getAgentModes(event).dryRun,
      review_ttl_hours: Number(config.posAgentReviewTtlHours || 48)
    }
  }
})
