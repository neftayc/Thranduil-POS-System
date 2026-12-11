import type { Money } from '../../../shared/domain/money'
import { cashSessionAlreadyOpen, noOpenCashSession } from '../domain/errors'
import { closeCash } from '../domain/sale'
import type { CashPorts } from './ports'

// Cash sessions (F6-T6, SV13): one open per user and main location; sales lock it FOR SHARE, closing FOR UPDATE.

export const openCashSession = async ({ cash }: CashPorts, input: { openingAmount: Money }) => {
  const id = await cash.insertSession(input.openingAmount)
  if (!id) throw cashSessionAlreadyOpen()
  return { id }
}

export const recordCashMovement = async ({ cash }: CashPorts, input: { type: 'cash_in' | 'cash_out'; amount: Money; reason: string }) => {
  const session = await cash.openSession('share')
  if (!session) throw noOpenCashSession()
  await cash.insertMovement(session.id, input.type, input.amount, input.reason)
}

/** The open session with its expected cash so far. */
export const getCashSummary = async ({ cash }: CashPorts) => {
  const session = await cash.openSession(null)
  if (!session) return null
  const { expected } = closeCash(session.openingAmount, await cash.flows(session.id), session.openingAmount)
  return { id: session.id, openedAt: session.openedAt, openingAmount: session.openingAmount, expected }
}

export const closeCashSession = async (ports: CashPorts, input: { countedAmount: Money; notes?: string | null }) => {
  const session = await ports.cash.openSession('update')
  if (!session) throw noOpenCashSession()
  const { expected, difference } = closeCash(session.openingAmount, await ports.cash.flows(session.id), input.countedAmount)
  await ports.cash.close(session.id, expected, input.countedAmount, input.notes ?? null)
  await ports.events.publish('CashSessionClosed', {
    sessionId: session.id, expected: expected.toNumericString(), counted: input.countedAmount.toNumericString(), difference: difference.toNumericString()
  })
  return { id: session.id, expected, difference }
}
