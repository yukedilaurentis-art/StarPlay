import React from 'react';

export const AppHeader: React.FC = () => {
  return (
    <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)] pb-2 shrink-0 select-none">
      <div className="flex items-center gap-2.5 py-2">
        <div className="w-7 h-7 rounded-xl overflow-hidden bg-black/60 border border-white/20 shadow-md shrink-0">
          <img
            src="/starplay_icon.png"
            alt="Star Play"
            loading="eager"
            decoding="sync"
            draggable={false}
            className="w-full h-full object-cover block"
          />
        </div>
        <span className="text-lg font-bold tracking-tight font-['Plus_Jakarta_Sans'] leading-tight">
          Star Play
        </span>
      </div>
    </header>
  );
};
