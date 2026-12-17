import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <section
      className={`rounded-[14px] border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_2px_10px_-2px_rgba(73,58,52,0.06)] transition-all duration-200 hover:border-[#D5B9A9] ${className}`}
    >
      {children}
    </section>
  );
}

interface CardHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function CardHeader({ title, subtitle, action }: CardHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E9DED2] px-5 py-4">
      <div>
        <h2 className="font-heading text-sm font-semibold tracking-tight text-[#352C28]">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-0.5 text-xs text-[#776B63]">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </div>
  );
}
