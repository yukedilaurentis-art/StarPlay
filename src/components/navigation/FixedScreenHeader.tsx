import React from 'react';
import { createPortal } from 'react-dom';

interface FixedScreenHeaderProps {
  title: string;
  isLight?: boolean;
  right?: React.ReactNode;
  active?: boolean;
}

export const FixedScreenHeader: React.FC<FixedScreenHeaderProps> = ({
  title,
  isLight = false,
  right,
  active = true,
}) => {
  if (!active) return null;

  const titleText = isLight ? 'text-slate-900' : 'text-white';

  return createPortal(
    <header className="app-fixed-header select-none">
      <div className="app-fixed-header-inner w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] min-h-[44px] flex items-center justify-between gap-3">
        <h1 className={`app-fixed-header-item text-2xl font-black tracking-tight ${titleText}`}>
          {title}
        </h1>
        {right && <div className="app-fixed-header-item shrink-0">{right}</div>}
      </div>
    </header>,
    document.body
  );
};
