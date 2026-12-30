import * as React from "react";
import { cn } from "@/lib/utils";
import { useOrgContextStore } from "@/stores/orgContextStore";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const BaseInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-colors",
          type === "number" &&
            "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
BaseInput.displayName = "BaseInput";

const isZero = (value: unknown) => value != null && String(value).trim() !== "" && Number(value) === 0;

/**
 * A number field for Top Food (feature flag docLinesQtyFirst): a 0 is blank while the field has focus,
 * so typing 40 gives 40, not 040. Only what is shown changes: left empty, the stored 0 shows again.
 */
const BlankZeroInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ value, onFocus, onBlur, onChange, ...props }, ref) => {
    const [blank, setBlank] = React.useState(false);
    return (
      <BaseInput
        {...props}
        ref={ref}
        value={blank && isZero(value) ? "" : value}
        onFocus={(event) => {
          setBlank(true);
          onFocus?.(event);
        }}
        onChange={(event) => {
          // A typed 0 (as in 0.5) stays visible; clearing the field leaves it empty.
          setBlank(event.target.value === "");
          onChange?.(event);
        }}
        onBlur={(event) => {
          setBlank(false);
          onBlur?.(event);
        }}
      />
    );
  }
);
BlankZeroInput.displayName = "BlankZeroInput";

const NumericInput = React.forwardRef<HTMLInputElement, InputProps>((props, ref) => {
  const blankZero = useOrgContextStore((s) => s.featureFlags?.docLinesQtyFirst === true);
  return blankZero ? <BlankZeroInput {...props} ref={ref} /> : <BaseInput {...props} ref={ref} />;
});
NumericInput.displayName = "NumericInput";

const Input = React.forwardRef<HTMLInputElement, InputProps>((props, ref) => {
  const editableNumber =
    (props.type === "number" || props.inputMode === "decimal") && props.value !== undefined && !props.readOnly;
  return editableNumber ? <NumericInput {...props} ref={ref} /> : <BaseInput {...props} ref={ref} />;
});
Input.displayName = "Input";

export { Input };

