export function requireValue<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined) throw new TypeError('Required value is missing');
  return value;
}
