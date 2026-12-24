import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useFloatingNodeId,
  useFloatingParentNodeId,
  useFocus,
  useHover,
  useId,
  useInteractions,
  useMergeRefs,
  useRole,
  type Placement,
} from "@floating-ui/react";
import * as React from "react";
import { useAnyPopoverStore } from "../state/modifier-popover.store";
import { escapeShuts } from "./popover-escape";

/** Clear of the window's edge by this much, px; and never held shorter than the least, however little room there is. */
const EDGE = 5;
const LEAST_ROOM = 120;

interface PopoverOptions {
  initialOpen?: boolean;
  placement?: Placement;
  floatOffset?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  openOnHover?: boolean;
  persistOnHoverContent?: boolean;
  /**
   * With `openOnHover`, open on a click too: a touch screen has no hover, so a
   * hover-only popover never opens on a phone.
   */
  openOnClick?: boolean;
}

function usePopover({
  initialOpen = false,
  placement = "left",
  floatOffset = 5,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  openOnHover = false,
  persistOnHoverContent = false, // stay open while hovering content
  openOnClick = false,
}: PopoverOptions = {}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(initialOpen);
  const [labelId, setLabelId] = React.useState<string | undefined>();
  const [descriptionId, setDescriptionId] = React.useState<
    string | undefined
  >();

  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = setControlledOpen ?? setUncontrolledOpen;
  // Brought up by the pointer resting on it, and nothing more.
  const byPointer = React.useRef(false);

  const floatingParentIdFromTree = useFloatingParentNodeId();

  const inheritedParentId = React.useContext(FloatingNodeContext);
  const parentId = inheritedParentId ?? floatingParentIdFromTree;

  const nodeId = useFloatingNodeId(parentId ?? undefined);

  const data = useFloating({
    nodeId,
    placement,
    open,
    onOpenChange: (now, _event, reason) => {
      byPointer.current = now && reason === "hover";
      setOpen(now);
    },
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(floatOffset),
      flip({
        crossAxis: placement.includes("-"),
        fallbackAxisSideDirection: "end",
        padding: EDGE,
      }),
      shift({ padding: EDGE }),
      // NEVER TALLER THAN THE ROOM THERE IS: how much, for the content to be held to. @see POPOVER_BARE
      size({
        padding: EDGE,
        apply: ({ availableHeight, elements }) =>
          elements.floating.style.setProperty("--popover-room", `${Math.max(LEAST_ROOM, Math.floor(availableHeight))}px`),
      }),
    ],
  });

  const context = data.context;

  // conditionally apply click or hover interaction
  const click = useClick(context, { enabled: !openOnHover || openOnClick });
  const hover = useHover(context, {
    enabled: openOnHover,
    handleClose: persistOnHoverContent
      ? safePolygon({ blockPointerEvents: true })
      : null,
  });

  // A hover popover opens on the keyboard's focus too: nothing only for the pointer.
  const focus = useFocus(context, { enabled: openOnHover });
  const dismiss = useDismiss(context, { bubbles: true });
  const role = useRole(context);

  // ESC IS ITS OWN while it is up, and shuts nothing behind it. @see escapeShuts
  const shut = React.useRef(context.onOpenChange);
  shut.current = context.onOpenChange;
  const { floating } = data.refs;
  React.useEffect(() => {
    if (!open) return;
    return escapeShuts({
      box: () => floating.current,
      asked: () => !byPointer.current,
      shut: (e) => shut.current(false, e, "escape-key"),
    });
  }, [open, floating]);

  const interactions = useInteractions([click, hover, focus, dismiss, role]);

  return React.useMemo(
    () => ({
      nodeId,
      parentId,
      open,
      setOpen,
      openOnHover,
      ...interactions,
      ...data,
      labelId,
      descriptionId,
      setLabelId,
      setDescriptionId,
    }),
    [
      open,
      setOpen,
      interactions,
      data,
      labelId,
      descriptionId,
      nodeId,
      parentId,
      openOnHover,
    ]
  );
}

type ContextType =
  | (ReturnType<typeof usePopover> & {
      setLabelId: React.Dispatch<React.SetStateAction<string | undefined>>;
      setDescriptionId: React.Dispatch<
        React.SetStateAction<string | undefined>
      >;
    })
  | null;

const PopoverContext = React.createContext<ContextType>(null);

const usePopoverContext = () => {
  const context = React.useContext(PopoverContext);

  if (context == null) {
    throw new Error("Popover components must be wrapped in <Popover />");
  }

  return context;
};

export function Popover({
  children,
  ...restOptions
}: {
  children: React.ReactNode;
} & PopoverOptions) {
  const popover = usePopover({ ...restOptions });

  // Keep a global count of open popovers, so anything that floats over the
  // page can tell whether one is open, whatever kind it is.
  const { open: trackOpen, close: trackClose } = useAnyPopoverStore.getState();
  React.useEffect(() => {
    if (popover.open) {
      trackOpen();
      return () => trackClose();
    }
  }, [popover.open]);

  return (
    <PopoverContext.Provider value={popover}>
      {children}
    </PopoverContext.Provider>
  );
}

interface PopoverTriggerProps {
  children: React.ReactNode;
  asChild?: boolean;
}

export const PopoverTrigger = React.forwardRef<
  HTMLElement,
  React.HTMLProps<HTMLElement> & PopoverTriggerProps
>(function PopoverTrigger({ children, asChild = false, ...props }, propRef) {
  const context = usePopoverContext();
  // @ts-expect-error nice
  const childrenRef = (children as unknown).ref;
  const ref = useMergeRefs([context.refs.setReference, propRef, childrenRef]);

  const triggerProps = context.getReferenceProps({
    ref,
    ...props,
    // @ts-expect-error nice
    ...(children as unknown)?.props,
    "data-state": context.open ? "open" : "closed",
  });

  const trigger =
    asChild && React.isValidElement(children) ? (
      React.cloneElement(children, triggerProps)
    ) : (
      <button type="button" {...triggerProps}>
        {children}
      </button>
    );

  return (
    // @ts-expect-error nice
    <FloatingNodeContext.Provider value={context.nodeId}>
      {trigger}
    </FloatingNodeContext.Provider>
  );
});

export const PopoverContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLProps<HTMLDivElement>
>(function PopoverContent({ style, ...props }, propRef) {
  const { context: floatingContext, ...context } = usePopoverContext();
  const ref = useMergeRefs([context.refs.setFloating, propRef]);

  if (!floatingContext.open) return null;

  return (
    <FloatingPortal>
      {/* A CARD THAT COMES UP ON ITS OWN, under the pointer or the focus, takes no focus: Enter is still the button's
          it is about. Tab goes on into it. One that was asked for by a press takes it. */}
      <FloatingFocusManager context={floatingContext} modal={false} initialFocus={context.openOnHover ? -1 : 0}>
        <div
          ref={ref}
          style={{
            ...context.floatingStyles,
            ...style,
            zIndex: style?.zIndex ?? 100,
            pointerEvents: "auto",
          }}
          aria-labelledby={context.labelId}
          aria-describedby={context.descriptionId}
          {...context.getFloatingProps(props)}
        >
          {props.children}
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
});

export const PopoverHeading = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLProps<HTMLHeadingElement>
>(function PopoverHeading(props, ref) {
  const { setLabelId } = usePopoverContext();
  const id = useId();

  // Only sets `aria-labelledby` on the Popover root element
  // if this component is mounted inside it.
  React.useLayoutEffect(() => {
    setLabelId(id);
    return () => setLabelId(undefined);
  }, [id, setLabelId]);

  return (
    <h2 {...props} ref={ref} id={id}>
      {props.children}
    </h2>
  );
});

export const PopoverDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLProps<HTMLParagraphElement>
>(function PopoverDescription(props, ref) {
  const { setDescriptionId } = usePopoverContext();
  const id = useId();

  // Only sets `aria-describedby` on the Popover root element
  // if this component is mounted inside it.
  React.useLayoutEffect(() => {
    setDescriptionId(id);
    return () => setDescriptionId(undefined);
  }, [id, setDescriptionId]);

  return <p {...props} ref={ref} id={id} />;
});

const FloatingNodeContext = React.createContext<string | null>(null);
