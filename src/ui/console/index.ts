/**
 * THE CONSOLE'S KIT: every piece of the UI built from its tokens and frames,
 * StrictMode-safe, both themes, keyboard-complete. arwes is used here and
 * nowhere else. @see src/ui/theme, src/ui/motion
 */
export { Frame, ASSEMBLE, toneStyle, toneVar, type FrameKind, type Tone } from "./frame";
export { SETTLE, TALK_CPS, Text, type TextMode } from "./text";
export { Backdrop, OverseerBackdrop } from "./backdrop";
export { Button, IconButton, Toggle, Segmented, Slider, Tile, FOCUS, type ButtonProps, type ButtonVariant } from "./controls";
export { isTopDialog, takesEscape, useFocusKept } from "./focus";
export { CONFIRM_GAP_MS, useConfirm } from "./confirm";
export { Panel, Card, Section, Dialog, Field, Fold, Label } from "./layout";
export { Num, CountUp, Stat, StatGrid, Meter, Badge, Chip, Kbd, Tooltip, Locked, Empty } from "./feedback";
export { Tabs, type TabItem } from "./tabs";
export { PopCard, PopGroup, PopRow, POPOVER_BARE, POPOVER_BODY } from "./popcard";
export { ErrorScreen } from "./error-screen";
export { Glitch, takeoverGlitch, useGlitch, useTakeoverGlitch, type GlitchOptions, type Kick } from "./glitch";
export { EntityGlitch, entityGlitch, useEntityGlitch, type EntityGlitchOptions } from "./entity-glitch";
export { WikiBook } from "./wiki-book";
export { registerWiki } from "./wiki-hooks";
