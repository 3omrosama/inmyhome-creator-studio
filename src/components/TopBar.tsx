import React from 'react';
import { Globe, LogOut, Menu, Moon, Sun } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale, ModuleId, SessionUser, ThemeMode } from '../types/studio';

interface TopBarProps {
  activeModule: ModuleId;
  locale: Locale;
  theme: ThemeMode;
  user: SessionUser;
  onOpenMobileNav: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeModule,
  locale,
  theme,
  user,
  onOpenMobileNav,
  onToggleLocale,
  onToggleTheme,
  onSignOut,
}) => {
  const t = TRANSLATIONS[locale];
  const mod = getModuleById(activeModule);
  const domainLabel = t.domains[mod.domain];
  const moduleLabel = t.modules[mod.id].title;

  return (
    <header className="h-16 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 lg:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
            {domainLabel}
          </span>
          <span className="text-slate-400 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {moduleLabel}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleLocale}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>{t.common.language}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-slate-600" />
          )}
          <span className="hidden sm:inline">
            {theme === 'dark' ? t.common.lightMode : t.common.darkMode}
          </span>
        </button>

        <div className="hidden md:flex items-center gap-2 ps-2 ms-1 border-s border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 max-w-[180px]">
          <span className="truncate font-medium">{user.displayName}</span>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title={t.common.signOut}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
          <span className="hidden sm:inline">{t.common.signOut}</span>
        </button>
      </div>
    </header>
  );
};
