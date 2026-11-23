// Minimal JSON Schema check covering the keywords the vendored Agent Plugins schema uses
// (type, properties, required, additionalProperties, const, minLength, maxLength, pattern, items).
// Kept tiny on purpose: the project adds no validation dependency for one schema.
type Schema = Record<string, any>;

export function validateAgainst(schema: Schema, value: unknown, path = '$'): string[] {
  const errors: string[] = [];
  if ('const' in schema && value !== schema.const) errors.push(`${path} must equal ${JSON.stringify(schema.const)}`);
  const type = schema.type as string | undefined;
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (type && actual !== type) return [...errors, `${path} must be ${type}, got ${actual}`];
  if (type === 'string') {
    const s = value as string;
    if (schema.minLength !== undefined && s.length < schema.minLength) errors.push(`${path} is shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && s.length > schema.maxLength) errors.push(`${path} is longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(s)) errors.push(`${path} does not match ${schema.pattern}`);
  }
  if (type === 'array' && schema.items) (value as unknown[]).forEach((v, i) => errors.push(...validateAgainst(schema.items, v, `${path}[${i}]`)));
  if (type === 'object') {
    const obj = value as Record<string, unknown>;
    for (const k of schema.required ?? []) if (!(k in obj)) errors.push(`${path}.${k} is required`);
    for (const [k, v] of Object.entries(obj)) {
      if (schema.properties?.[k]) errors.push(...validateAgainst(schema.properties[k], v, `${path}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${k} is not allowed`);
      else if (typeof schema.additionalProperties === 'object') errors.push(...validateAgainst(schema.additionalProperties, v, `${path}.${k}`));
    }
  }
  return errors;
}
