import { ClassNameValue, twMerge } from "tailwind-merge";
import { useGeneratorPurchase } from "../hooks/use-purchase-generator";
import { Button } from "../ui/console";
import { formatCurrency } from "../utils/money-utils";

export const GeneratorBuyButton = ({
  id,
  className,
}: {
  id: string;
  className?: ClassNameValue;
}) => {
  const { cost, affordable, housed, onPurchase, max, purchaseMode } =
    useGeneratorPurchase(id);

  // TWO REASONS A HIRE CAN BE REFUSED, and they want different words. "No
  // beds" is a thing the player fixes on the MAP, not by waiting for money,
  // and a button that only ever says the price would leave them waiting. The
  // cure is in the row's popover, which a pointer or a tap on the button gets
  // through to it: a disabled button hears neither. @see Generators
  const blocked = !affordable || !housed;

  return (
    <Button
      data-hint={`buy-${id}`}
      onClick={onPurchase}
      disabled={blocked}
      className={twMerge(
        "min-w-32 flex gap-2",
        blocked ? " cursor-not-allowed" : " cursor-pointer",
        !housed && "pointer-events-none",
        className
      )}
    >
      {!housed ? (
        <span className="text-warn">No beds</span>
      ) : (
        <>
          {/* (What a press does, before what it costs: the figure alone in its box read as a field.) */}
          <span>Hire</span>
          <span className="text-money">{formatCurrency(cost)}</span>
          <span className="opacity-70">
            {purchaseMode === "max" && max.amount > 1 && <>({max.amount})</>}
          </span>
        </>
      )}
    </Button>
  );
};
