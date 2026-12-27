/** Shared shape rules: responses use `id`, and never include internal fields. */
export function cleanJson(schema) {
  schema.set('toJSON', {
    transform(doc, ret) {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      delete ret.schoolId;
      delete ret.passwordHash;
      return ret;
    },
  });
}

/** Marks records made by the demo seed, so they are never mistaken for real ones. */
export function testDataFlag(schema) {
  schema.add({ isTest: { type: Boolean, default: undefined } });
}
