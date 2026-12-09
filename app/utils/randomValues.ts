export const passwordGroups = [
  { id: 'lowercase', label: 'Lowercase', characters: 'abcdefghijklmnopqrstuvwxyz' },
  { id: 'uppercase', label: 'Uppercase', characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { id: 'numbers', label: 'Numbers', characters: '0123456789' },
  { id: 'symbols', label: 'Symbols', characters: '!@#$%^&*()-_=+[]{}:,.?' },
] as const

export type PasswordGroup = typeof passwordGroups[number]['id']
export type RandomEncoding = 'hex' | 'base64' | 'base64url'

export function randomBytes(size: number, minimum = 1): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(size) || size < minimum || size > 4096) {
    throw new Error(`Enter a byte size from ${minimum} to 4096.`)
  }
  return crypto.getRandomValues(new Uint8Array(size))
}

export function encodeRandomBytes(bytes: Uint8Array, encoding: RandomEncoding): string {
  if (encoding === 'hex') {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  }

  const base64 = btoa(String.fromCharCode(...bytes))
  return encoding === 'base64url'
    ? base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
    : base64
}

export function randomPassword(length: number, selected: PasswordGroup[], excludeSimilar: boolean): string {
  if (!Number.isInteger(length) || length < 12 || length > 256) {
    throw new Error('Enter a password length from 12 to 256 characters.')
  }

  const groups = getPasswordAlphabets(selected, excludeSimilar)
  if (!groups.length) throw new Error('Select at least one character set.')

  const alphabet = groups.join('')
  const cutoff = 256 - (256 % alphabet.length)

  // Reject biased byte values and passwords that omit a selected group.
  while (true) {
    let password = ''
    while (password.length < length) {
      for (const byte of randomBytes(length - password.length)) {
        if (byte < cutoff) password += alphabet.charAt(byte % alphabet.length)
      }
    }
    if (groups.every(group => [...password].some(character => group.includes(character)))) {
      return password
    }
  }
}


function getPasswordAlphabets(selected: PasswordGroup[], excludeSimilar: boolean): string[] {
  return passwordGroups
    .filter(group => selected.includes(group.id))
    .map(group => excludeSimilar ? group.characters.replace(/[Il1O0o]/g, '') : group.characters)
}

export function passwordEntropy(length: number, selected: PasswordGroup[], excludeSimilar: boolean): number {
  const groups = getPasswordAlphabets(selected, excludeSimilar)
  const alphabetSize = groups.join('').length
  let validCount = 0n

  // Inclusion-exclusion counts passwords that contain every selected group.
  for (let mask = 0; mask < (1 << groups.length); mask++) {
    let remaining = alphabetSize
    let sign = 1n
    groups.forEach((group, index) => {
      if (mask & (1 << index)) {
        remaining -= group.length
        sign = -sign
      }
    })
    validCount += sign * BigInt(remaining) ** BigInt(length)
  }

  return validCount > 0n ? validCount.toString(2).length - 1 : 0
}
