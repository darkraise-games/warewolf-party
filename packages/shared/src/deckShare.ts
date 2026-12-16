import { z } from 'zod';

import { DeckDefinitionSchema, type DeckDefinition } from './deckDefinition';

const prefix = 'WWP-DECK-1:';
const limit = 8192;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export const DeckShareSchema = z
  .object({
    version: z.literal(1),
    kind: z.literal('werewolf-party-deck'),
    definition: DeckDefinitionSchema.refine(
      (definition) => definition.source === 'custom',
      'Only custom decks can be shared',
    ),
  })
  .strict();

function base64url(bytes: string): string {
  let result = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const word =
      (bytes.charCodeAt(index) << 16) |
      ((bytes.charCodeAt(index + 1) || 0) << 8) |
      (bytes.charCodeAt(index + 2) || 0);
    result += alphabet.charAt(word >>> 18) + alphabet.charAt((word >>> 12) & 63);
    if (index + 1 < bytes.length) result += alphabet.charAt((word >>> 6) & 63);
    if (index + 2 < bytes.length) result += alphabet.charAt(word & 63);
  }
  return result;
}

export function encodeDeckShare(definition: DeckDefinition): string {
  const share = DeckShareSchema.parse({ version: 1, kind: 'werewolf-party-deck', definition });
  const bytes = encodeURIComponent(JSON.stringify(share)).replace(
    /%([A-F\d]{2})/g,
    (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)),
  );
  if (bytes.length > limit) throw new Error('Shared deck exceeds the 8 KiB limit');
  return prefix + base64url(bytes);
}

export function decodeDeckShare(text: string): DeckDefinition {
  const value = text.trim();
  if (!value.startsWith(prefix)) throw new Error('Unsupported shared deck format');
  const encoded = value.slice(prefix.length);
  if (encoded.length > Math.ceil((limit * 4) / 3))
    throw new Error('Shared deck exceeds the 8 KiB limit');
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1)
    throw new Error('Invalid shared deck encoding');
  let bytes = '',
    word = 0,
    bits = 0;
  for (const character of encoded) {
    word = (word << 6) | alphabet.indexOf(character);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes += String.fromCharCode((word >>> bits) & 255);
    }
  }
  if (bytes.length > limit) throw new Error('Shared deck exceeds the 8 KiB limit');
  if (base64url(bytes) !== encoded) throw new Error('Invalid shared deck encoding');
  const json = decodeURIComponent(
    Array.from(
      bytes,
      (character) => '%' + character.charCodeAt(0).toString(16).padStart(2, '0'),
    ).join(''),
  );
  return DeckShareSchema.parse(JSON.parse(json)).definition;
}
