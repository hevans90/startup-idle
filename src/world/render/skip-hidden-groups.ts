/**
 * A RENDER GROUP NOBODY CAN SEE IS NOT GONE OVER. Pixi looks over every render group under what it draws, each
 * frame — its changed children, its transforms, its batches — whether or not it is shown; and a map is two render
 * groups a band and one a chunk of bands (@see bands), nearly all of them hidden when the view is close. On a map of
 * a thousand tiles that was four thousand of them and two milliseconds of every frame.
 *
 * One hidden — itself, or anything between it and the group it is drawn in — is left as it is, with what is under
 * it: what changed in it waits, and is gone over on the first frame it is shown, before it is drawn. The group a
 * render is asked for is never skipped.
 */
type Node = { visible: boolean; parent: Node | null };
type Group = { root: Node; renderGroupParent: Group | null };
type Groups = { _updateRenderGroups?: (g: Group) => void; _updateCachedRenderGroups?: (g: Group, cached: unknown) => void };

/** Start skipping them on a renderer; the function returned puts it back as it was. */
export function skipHiddenGroups(renderer: unknown): () => void {
  const groups = (renderer as { renderGroup?: Groups }).renderGroup;
  const real = groups?._updateRenderGroups, realCached = groups?._updateCachedRenderGroups;
  if (!groups || !real) return () => {};
  const hidden = (g: Group) => {
    const stop = g.renderGroupParent?.root ?? null;
    for (let p: Node | null = g.root; p && p !== stop; p = p.parent) if (!p.visible) return true;
    return false;
  };
  let depth = 0;
  const mine = function (this: Groups, g: Group) {
    if (depth > 0 && hidden(g)) return;
    depth++;
    try { real.call(this, g); } finally { depth--; }
  };
  // (And the walk before it, which tells every group its numbers are out of date: the same groups, left the same
  // way — one shown again is told on that frame, before it is gone over.)
  let deep = 0;
  const cached = realCached && function (this: Groups, g: Group, c: unknown) {
    if (deep > 0 && hidden(g)) return;
    deep++;
    try { realCached.call(this, g, c); } finally { deep--; }
  };
  groups._updateRenderGroups = mine;
  if (cached) groups._updateCachedRenderGroups = cached;
  return () => {
    if (groups._updateRenderGroups === mine) groups._updateRenderGroups = real;
    if (cached && groups._updateCachedRenderGroups === cached) groups._updateCachedRenderGroups = realCached;
  };
}
