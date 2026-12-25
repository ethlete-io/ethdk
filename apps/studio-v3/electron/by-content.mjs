/**
 * `compute` remembered by the values it is called with, the last `limit` of them. It may read nothing but these values (no file,
 * no clock), and whoever gets a result may not change it. A call that throws is not remembered.
 * @template {unknown[]} Input
 * @template Value
 * @param {(...input: Input) => Value} compute
 * @returns {(...input: Input) => Value}
 */
export const onceByContent = (compute, { limit = 400 } = {}) => {
  /** @type {Map<string, { value: Value }>} */
  const known = new Map();

  return (...input) => {
    const key = JSON.stringify(input);
    const found = known.get(key) ?? { value: compute(...input) };
    known.delete(key);
    known.set(key, found);
    if (known.size > limit) known.delete(/** @type {string} */ (known.keys().next().value));

    return found.value;
  };
};
