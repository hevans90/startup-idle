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
type Groups = { _updateRenderGroups?: (g: Group) => void };

/** Start skipping them on a renderer; the function returned puts it back as it was. */
export function skipHiddenGroups(renderer: unknown): () => void {
  const groups = (renderer as { renderGroup?: Groups }).renderGroup;
  const real = groups?._updateRenderGroups;
  if (!groups || !real) return () => {};
  let depth = 0;
  const mine = function (this: Groups, g: Group) {
    if (depth > 0) {
      const stop = g.renderGroupParent?.root ?? null;
      for (let p: Node | null = g.root; p && p !== stop; p = p.parent) if (!p.visible) return;
    }
    depth++;
    try { real.call(this, g); } finally { depth--; }
  };
  groups._updateRenderGroups = mine;
  return () => { if (groups._updateRenderGroups === mine) groups._updateRenderGroups = real; };
}
