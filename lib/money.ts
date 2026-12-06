const MONEY_PATTERN = /^(-?)(\d+)(?:\.(\d{1,2}))?$/

export function parseMoneyToMinorUnits(value: string): bigint {
  const match = MONEY_PATTERN.exec(value)
  if (!match) throw new Error('Invalid decimal money value')

  const sign = match[1] === '-' ? -1n : 1n
  const whole = BigInt(match[2])
  const fraction = BigInt((match[3] ?? '').padEnd(2, '0'))
  return sign * (whole * 100n + fraction)
}

export function formatMinorUnits(amount: bigint): string {
  const sign = amount < 0n ? '-' : ''
  const absolute = amount < 0n ? -amount : amount
  const whole = absolute / 100n
  const fraction = String(absolute % 100n).padStart(2, '0')
  return `${sign}$${whole.toLocaleString('en-US')}.${fraction}`
}

export function formatMoney(value: string): string {
  return formatMinorUnits(parseMoneyToMinorUnits(value))
}

export function multiplyMoney(value: string, quantity: number): string {
  if (!Number.isSafeInteger(quantity)) throw new Error('Invalid money quantity')
  return formatMinorUnits(parseMoneyToMinorUnits(value) * BigInt(quantity))
}

export function totalMoney(items: { amount: string; quantity: number }[]): string {
  return formatMinorUnits(items.reduce(
    (total, item) => {
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 0) {
        throw new Error('Invalid money quantity')
      }
      return total + parseMoneyToMinorUnits(item.amount) * BigInt(item.quantity)
    },
    0n,
  ))
}

export function isValidMoneyInput(value: string): boolean {
  return /^\d+(?:\.\d{1,2})?$/.test(value)
}
