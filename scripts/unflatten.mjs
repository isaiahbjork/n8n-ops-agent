// n8n stores execution data "flatted": strings inside objects are indexes into the top-level array.
export function unflatten(text) {
  const arr = JSON.parse(text);
  const memo = new Map();
  const rev = i => {
    if (memo.has(i)) return memo.get(i);
    const v = arr[i];
    if (v === null || typeof v !== 'object') return v;
    const out = Array.isArray(v) ? [] : {};
    memo.set(i, out);
    for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' ? rev(+x) : x;
    return out;
  };
  return rev(0);
}
