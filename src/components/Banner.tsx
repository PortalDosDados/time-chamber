import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ReactNode } from "react";

export type BannerVariant = "info" | "success" | "warning" | "error";

export interface BannerProps {
  variant?: BannerVariant;
  title?: string;
  message: ReactNode;
  onClose?: () => void;
  className?: string;
}

const VARIANT_STYLES: Record<
  BannerVariant,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: "border-sky-200 bg-sky-50 text-sky-900",
    iconColor: "text-sky-600",
    Icon: Info,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-900",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  error: {
    container: "border-rose-200 bg-rose-50 text-rose-900",
    iconColor: "text-rose-600",
    Icon: XCircle,
  },
};

export function Banner({ variant = "info", title, message, onClose, className = "" }: BannerProps) {
  const { container, iconColor, Icon } = VARIANT_STYLES[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xs ${container} ${className}`.trim()}
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold leading-5">{title}</p> : null}
        <div className={title ? "mt-0.5 leading-5 opacity-90" : "leading-5"}>{message}</div>
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="rounded-lg p-1 opacity-70 transition hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
