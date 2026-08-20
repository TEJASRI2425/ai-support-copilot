const { badRequest } = require('./error');

// Small composable validators — enough for the foundation without a heavy dependency.
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const oneOf = (values) => (v) => typeof v === 'string' && values.includes(v);
const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
const isPositiveIntString = (v) => isPositiveInt(Number(v)) && String(Number(v)) === String(v).trim();

// Ensures body contains required non-empty string fields.
function requireStringFields(body, fields) {
  const missing = fields.filter((f) => !isNonEmptyString(body[f]));
  if (missing.length > 0) {
    throw badRequest(`Missing or empty required field(s): ${missing.join(', ')}`);
  }
}

// Ensures body fields (when present) match an enum; throws otherwise.
function requireEnumFields(body, fieldToAllowedValues) {
  const invalid = [];
  for (const [field, allowed] of Object.entries(fieldToAllowedValues)) {
    if (body[field] !== undefined && !oneOf(allowed)(body[field])) {
      invalid.push(`${field} must be one of: ${allowed.join(', ')}`);
    }
  }
  if (invalid.length > 0) throw badRequest(invalid.join('; '));
}

module.exports = {
  isNonEmptyString,
  oneOf,
  isPositiveInt,
  isPositiveIntString,
  requireStringFields,
  requireEnumFields,
};
