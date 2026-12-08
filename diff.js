// Line-by-line comparison of two texts.
// window.Diff.lines(oldText, newText) -> { ops: [{ type: ' ' | '-' | '+', text, oldNo, newNo }], coarse }
(() =>
{
  'use strict';

  const MAX_CELLS = 6e6; // beyond this the middle part is shown as "all removed, all added"

  function split(text)
  {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop(); // trailing newline is not an extra line
    return lines;
  }

  function lines(oldText, newText)
  {
    const a = split(oldText);
    const b = split(newText);
    const ops = [];
    let oldNo = 0;
    let newNo = 0;
    const same = (text) => ops.push({ type: ' ', text, oldNo: ++oldNo, newNo: ++newNo });
    const del = (text) => ops.push({ type: '-', text, oldNo: ++oldNo, newNo: null });
    const add = (text) => ops.push({ type: '+', text, oldNo: null, newNo: ++newNo });

    // Identical lines at the start and end need no comparison.
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length;
    let endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

    for (let i = 0; i < start; i++) same(a[i]);

    const A = a.slice(start, endA);
    const B = b.slice(start, endB);
    let coarse = false;
    if (A.length * B.length > MAX_CELLS)
    {
      coarse = true;
      A.forEach(del);
      B.forEach(add);
    }
    else
    {
      // Longest common subsequence table, filled from the end.
      const w = B.length + 1;
      const t = new Uint32Array((A.length + 1) * w);
      for (let i = A.length - 1; i >= 0; i--)
      {
        for (let j = B.length - 1; j >= 0; j--)
        {
          t[i * w + j] = A[i] === B[j]
            ? t[(i + 1) * w + j + 1] + 1
            : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
        }
      }
      let i = 0;
      let j = 0;
      while (i < A.length && j < B.length)
      {
        if (A[i] === B[j]) { same(A[i]); i++; j++; }
        else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) del(A[i++]);
        else add(B[j++]);
      }
      while (i < A.length) del(A[i++]);
      while (j < B.length) add(B[j++]);
    }

    for (let i = endA; i < a.length; i++) same(a[i]);
    return { ops, coarse };
  }

  window.Diff = { lines };
})();
