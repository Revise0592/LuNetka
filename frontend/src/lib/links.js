// What a link looks like on the map and in the pickers. A fiber cable is a link of kind
// "cable" with `medium: "fiber"` (backend/schema.py): it takes a port and counts as a
// cable everywhere, only its look and name differ. Pure helpers, tested with `npm test`.

/** The looks offered in the pickers and the legend; `link.<look>` is the name, LINK_ICONS[look] the icon. */
export const LINK_LOOKS = ['cable', 'fiber', 'wifi', 'internet', 'tailscale'];

/** The legend also explains the Pangolin line, which is only drawn from the live status. */
export const legendLooks = (pangolin) => (pangolin ? [...LINK_LOOKS, 'pangolin'] : LINK_LOOKS);

/** {kind, medium} of a link or a map line → its look. */
export const linkLook = (l) => {
  const kind = l?.kind || 'cable';
  return kind === 'cable' && l?.medium === 'fiber' ? 'fiber' : kind;
};

/** A look picked in a form → what the config stores. */
export const lookFields = (look) => (look === 'fiber' ? { kind: 'cable', medium: 'fiber' } : { kind: look, medium: undefined });
